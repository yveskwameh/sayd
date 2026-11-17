package com.yveskwameh.sayd

import android.content.Context
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential

/**
 * Google sign-in on Android (17 Nov 2026), with Android's own Credential Manager ("Sign in with Google").
 * Android shows Google's account picker, then hands back an ID token whose audience is Sayd's Web OAuth client
 * (BuildConfig.GOOGLE_WEB_CLIENT_ID). The token goes to the same /v1/auth/google route the Mac uses, so the same
 * email is the same account everywhere. The backend's GOOGLE_CLIENT_IDS must list the Web client ID.
 * Google only answers when the app's signing key (debug, upload or Play's) is registered as an Android OAuth client.
 */
object GoogleSignIn {
    /** Off until the Web client ID is filled in (app/build.gradle.kts). */
    val available: Boolean get() = BuildConfig.GOOGLE_WEB_CLIENT_ID.isNotBlank()

    sealed interface Result {
        data class Picked(val idToken: String, val email: String) : Result
        data object Cancelled : Result
        data class Failed(val message: String) : Result
    }

    /** Must be given an Activity context: Android shows the account picker over it. */
    suspend fun pick(activity: Context): Result {
        val option = GetSignInWithGoogleOption.Builder(BuildConfig.GOOGLE_WEB_CLIENT_ID).build()
        val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
        return try {
            val credential = CredentialManager.create(activity).getCredential(activity, request).credential
            if (credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                val google = GoogleIdTokenCredential.createFrom(credential.data)
                Result.Picked(google.idToken, google.id)
            } else {
                SaydLog.add("google: unexpected credential ${credential.type}")
                Result.Failed(TRY_AGAIN)
            }
        } catch (e: GetCredentialCancellationException) {
            Result.Cancelled
        } catch (e: NoCredentialException) {
            SaydLog.add("google: no account")
            Result.Failed("There's no Google account on this phone. Add one in Android's Settings, or use your email.")
        } catch (e: Exception) {
            SaydLog.add("google: ${e.javaClass.simpleName}: ${e.message}")
            Result.Failed(TRY_AGAIN)
        }
    }

    private const val TRY_AGAIN = "Google sign-in didn't work. Try again, or use your email."
}
