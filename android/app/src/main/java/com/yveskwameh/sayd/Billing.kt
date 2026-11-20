package com.yveskwameh.sayd

import android.app.Activity
import android.content.Context
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import kotlin.concurrent.thread

/**
 * Pro bought inside the app through Google Play's billing (20 Nov 2026). Only the Play build sells this way
 * (BuildConfig.PLAY_BILLING): Google Play's payments policy doesn't let the Play version send people to the website.
 *
 * The purchase belongs to the Sayd account. Play is told the Sayd user id (obfuscatedAccountId), and every purchase
 * goes to Sayd's server (POST /v1/billing/play), which checks it with Google, gives Pro on every device and
 * acknowledges it. Purchases are sent again whenever the app opens, so one made while offline still counts.
 *
 * Play Console: subscription "sayd_pro" (base plans "monthly" and "yearly") and one-time product "sayd_founder".
 */
object Billing {
    const val PRO = "sayd_pro"
    const val FOUNDER = "sayd_founder"

    enum class Plan(val basePlan: String?) { Monthly("monthly"), Yearly("yearly"), Founder(null) }

    /** Prices as Google Play shows them to this person, in their own currency. Null until Play has answered. */
    @Volatile var prices: Map<Plan, String> = emptyMap()
        private set
    /** True while a purchase is with Google Play or with Sayd's server. */
    @Volatile var busy = false
        private set
    /** True when this Google account has a Sayd Pro subscription from Google Play (Manage goes to Google Play). */
    @Volatile var ownsPlay = false
        private set
    /** The last thing to tell the person (a problem, or that a payment is waiting), or null. */
    @Volatile var message: String? = null
    /**
     * True when Google Play has taken a payment that Sayd's server hasn't confirmed yet. Get Pro then finishes that
     * payment instead of opening Play's sheet again (Play refuses a new purchase until the first one is acknowledged).
     */
    @Volatile var unconfirmed = false
        private set

    /** Called on the main thread whenever prices, busy, message or the plan change, so the screens redraw. */
    var onChange: (() -> Unit)? = null

    private var client: BillingClient? = null
    private var details: Map<String, ProductDetails> = emptyMap()
    private var appContext: Context? = null
    private var tokenFor: (() -> String?)? = null
    private val main = android.os.Handler(android.os.Looper.getMainLooper())

    private fun changed() = main.post { onChange?.invoke() }

    /**
     * Connects to Google Play, reads the prices and sends any purchases Play knows about to Sayd's server.
     * `token` gives the current Sayd session token (null when signed out). Safe to call on every app open.
     */
    fun start(context: Context, token: () -> String?) {
        if (!BuildConfig.PLAY_BILLING) return
        appContext = context.applicationContext
        tokenFor = token
        val c = client ?: BillingClient.newBuilder(context.applicationContext)
            .setListener { result, purchases -> onPurchases(result, purchases) }
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build()
            .also { client = it }
        if (c.isReady) {
            loadPrices()
            sync()
            return
        }
        c.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(result: BillingResult) {
                if (result.responseCode == BillingClient.BillingResponseCode.OK) {
                    loadPrices()
                    sync()
                } else {
                    SaydLog.add("billing: setup ${result.responseCode}")
                }
            }

            override fun onBillingServiceDisconnected() {
                // enableAutoServiceReconnection reconnects on the next call.
            }
        })
    }

    private fun loadPrices() {
        val c = client ?: return
        val subs = QueryProductDetailsParams.newBuilder().setProductList(
            listOf(QueryProductDetailsParams.Product.newBuilder().setProductId(PRO).setProductType(BillingClient.ProductType.SUBS).build())
        ).build()
        val once = QueryProductDetailsParams.newBuilder().setProductList(
            listOf(QueryProductDetailsParams.Product.newBuilder().setProductId(FOUNDER).setProductType(BillingClient.ProductType.INAPP).build())
        ).build()
        for (params in listOf(subs, once)) {
            c.queryProductDetailsAsync(params) { result, list ->
                if (result.responseCode != BillingClient.BillingResponseCode.OK) {
                    SaydLog.add("billing: prices ${result.responseCode}")
                    return@queryProductDetailsAsync
                }
                val found = list.productDetailsList
                synchronized(this) { details = details + found.associateBy { it.productId } }
                val p = prices.toMutableMap()
                for (d in found) {
                    if (d.productId == PRO) {
                        for (offer in d.subscriptionOfferDetails.orEmpty()) {
                            if (offer.offerId != null) continue // base plans only, no offers
                            val price = offer.pricingPhases.pricingPhaseList.lastOrNull()?.formattedPrice ?: continue
                            when (offer.basePlanId) {
                                "monthly" -> p[Plan.Monthly] = price
                                "yearly" -> p[Plan.Yearly] = price
                            }
                        }
                    } else if (d.productId == FOUNDER) {
                        d.oneTimePurchaseOfferDetails?.formattedPrice?.let { p[Plan.Founder] = it }
                    }
                }
                prices = p
                changed()
            }
        }
    }

    /** Opens Google Play's purchase sheet. `accountId` is the Sayd user id, so the purchase can only count for it. */
    fun buy(activity: Activity, plan: Plan, accountId: String) {
        val c = client
        if (unconfirmed && c != null && c.isReady) {
            // A payment already went through: finish it rather than asking Google Play for a second one.
            busy = true
            message = "Payment received. Turning on Pro…"
            changed()
            sync(fromSheet = true)
            return
        }
        if (c == null || !c.isReady) {
            message = "Google Play isn't ready yet. Check your connection and try again."
            changed()
            return
        }
        val product = details[if (plan == Plan.Founder) FOUNDER else PRO]
        if (product == null) {
            message = "Couldn't load Pro from Google Play. Try again in a moment."
            changed()
            loadPrices()
            return
        }
        val builder = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(product)
        if (plan != Plan.Founder) {
            val offer = product.subscriptionOfferDetails?.firstOrNull { it.basePlanId == plan.basePlan && it.offerId == null }
            if (offer == null) {
                message = "That plan isn't available on Google Play right now."
                changed()
                return
            }
            builder.setOfferToken(offer.offerToken)
        }
        val params = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(listOf(builder.build()))
            .setObfuscatedAccountId(accountId)
            .build()
        message = null
        busy = true
        changed()
        val result = c.launchBillingFlow(activity, params)
        if (result.responseCode != BillingClient.BillingResponseCode.OK) {
            busy = false
            message = problem(result.responseCode)
            changed()
        }
    }

    private fun onPurchases(result: BillingResult, purchases: List<Purchase>?) {
        when (result.responseCode) {
            BillingClient.BillingResponseCode.OK -> send(purchases.orEmpty(), fromSheet = true)
            BillingClient.BillingResponseCode.USER_CANCELED -> { busy = false; changed() }
            BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED -> { busy = false; sync() }
            else -> {
                SaydLog.add("billing: purchase result ${result.responseCode}")
                busy = false
                message = problem(result.responseCode)
                changed()
                // Play sometimes reports a problem after the payment went through. Ask Play what this account owns,
                // so a payment that did go through still turns Pro on.
                sync(fromSheet = true)
            }
        }
    }

    /** Sends every purchase Play knows about to Sayd's server (on open, and after "already owned"). */
    fun sync(fromSheet: Boolean = false) {
        val c = client ?: return
        if (!c.isReady) return
        for (type in listOf(BillingClient.ProductType.SUBS, BillingClient.ProductType.INAPP)) {
            c.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(type).build()) { result, list ->
                if (result.responseCode == BillingClient.BillingResponseCode.OK) {
                    // From the Get Pro button, only purchases that still need confirming are worth reporting on.
                    send(list, fromSheet = fromSheet && list.any { !it.isAcknowledged })
                }
            }
        }
    }

    private fun send(purchases: List<Purchase>, fromSheet: Boolean) {
        val token = tokenFor?.invoke()
        if (token == null) {
            busy = false
            changed()
            return
        }
        thread(name = "sayd-billing") {
            var waiting = false
            var stillUnconfirmed = false
            var confirmed = false
            for (p in purchases) {
                if (p.purchaseState == Purchase.PurchaseState.PENDING) { waiting = true; continue }
                if (p.purchaseState != Purchase.PurchaseState.PURCHASED) continue
                val product = p.products.firstOrNull() ?: continue
                if (product == PRO) ownsPlay = true
                if (fromSheet && !p.isAcknowledged) {
                    message = "Payment received. Turning on Pro…"
                    changed()
                }
                // Acknowledged purchases are sent too, so a renewal or a cancellation reaches the server sooner
                // than its own 15-minute check. A purchase Sayd hasn't confirmed yet is tried again for about a
                // minute when the server or the connection fails, so a paid person isn't left waiting.
                val delays = if (p.isAcknowledged) emptyList() else listOf(2L, 3L, 5L, 10L, 15L, 25L)
                var attempt = 0
                while (true) {
                    try {
                        val reply = Api.playPurchase(token, p.purchaseToken, product)
                        if (reply.optString("result") == "pending") waiting = true
                        if (!p.isAcknowledged) confirmed = true
                        break
                    } catch (e: ApiError) {
                        SaydLog.add("billing: server said ${e.code} (try ${attempt + 1})")
                        val retry = e.status >= 500 || e.status == 429
                        if (!retry || attempt >= delays.size) {
                            if (!p.isAcknowledged) stillUnconfirmed = true
                            if (fromSheet) message = if (retry) STILL_CONFIRMING else e.message
                            break
                        }
                    } catch (e: Exception) {
                        SaydLog.add("billing: couldn't reach Sayd (${e.javaClass.simpleName}, try ${attempt + 1})")
                        if (attempt >= delays.size) {
                            if (!p.isAcknowledged) stillUnconfirmed = true
                            if (fromSheet) message = STILL_CONFIRMING
                            break
                        }
                    }
                    Thread.sleep(delays[attempt] * 1000)
                    attempt++
                }
            }
            unconfirmed = stillUnconfirmed
            if (fromSheet && confirmed && !stillUnconfirmed) message = null
            if (fromSheet && waiting) message = "Google Play is waiting for your payment. Pro starts as soon as it goes through."
            busy = false
            changed()
        }
    }

    private fun problem(code: Int): String = when (code) {
        BillingClient.BillingResponseCode.SERVICE_UNAVAILABLE, BillingClient.BillingResponseCode.SERVICE_DISCONNECTED,
        BillingClient.BillingResponseCode.NETWORK_ERROR -> "Couldn't reach Google Play. Check your connection and try again."
        BillingClient.BillingResponseCode.BILLING_UNAVAILABLE -> "Google Play billing isn't available on this phone or account."
        BillingClient.BillingResponseCode.ITEM_UNAVAILABLE -> "That plan isn't available on Google Play right now."
        else -> "Google Play didn't finish the payment. If you were charged, Pro turns on by itself in a moment."
    }

    private const val STILL_CONFIRMING =
        "Your payment went through. Sayd is still confirming it with Google Play and turns Pro on as soon as it can. " +
            "You won't be charged twice."

    /** Google Play's own page for managing the subscription (change plan, payment method, cancel). */
    fun manageUrl(): String = "https://play.google.com/store/account/subscriptions?package=${BuildConfig.APPLICATION_ID}&sku=$PRO"
}
