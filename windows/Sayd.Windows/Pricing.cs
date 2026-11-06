using System;
using System.Globalization;
using System.Text.Json;
using System.Threading.Tasks;

namespace Sayd;

/// Every price and plan number the app shows, in one place (Pricing.swift).
/// Prices come from Sayd's server (GET /v1/prices), which the admin dashboard's Pricing screen changes together with
/// Polar and the website. The last prices seen are kept in settings; the launch prices are used until the server answers once.
internal static class Pricing
{
    public const int FoundingPlaces = 500, FreeCloudWords = 4000, GuaranteeDays = 30;

    public static int ProMonthlyCents { get; private set; } = 600;
    public static int ProYearlyCents { get; private set; } = 5400;
    public static int FoundingCents { get; private set; } = 7900;

    /// Asks the server for today's prices. Returns true when something changed.
    public static async Task<bool> Refresh()
    {
        try
        {
            var r = await SaydApi.Get("/v1/prices", TimeSpan.FromSeconds(10));
            int m = r.GetProperty("proMonthly").GetInt32(), y = r.GetProperty("proYearly").GetInt32(), f = r.GetProperty("founder").GetInt32();
            bool changed = m != ProMonthlyCents || y != ProYearlyCents || f != FoundingCents;
            if (m >= 100) ProMonthlyCents = m;
            if (y >= 100) ProYearlyCents = y;
            if (f >= 100) FoundingCents = f;
            return changed;
        }
        catch { return false; }
    }

    /// "$6", "$54", "$4.50" from cents.
    public static string Dollars(int cents) => cents % 100 == 0
        ? "$" + (cents / 100).ToString(CultureInfo.InvariantCulture)
        : "$" + (cents / 100.0).ToString("0.00", CultureInfo.InvariantCulture);

    public static string YearlyPerMonth => Dollars((int)Math.Round(ProYearlyCents / 12.0));
    public static int YearlySavingPercent => Math.Max(0, (int)Math.Round((1 - (double)ProYearlyCents / (ProMonthlyCents * 12)) * 100));
    public static string MonthlyPrice => Dollars(ProMonthlyCents);
    public static string YearlyPrice => Dollars(ProYearlyCents);
    public static string FoundingPrice => Dollars(FoundingCents);
    public static string MonthlyText => $"{MonthlyPrice} a month";
    public static string YearlyText => $"{YearlyPrice} a year";
    public static string FreeCloudWordsText => FreeCloudWords.ToString("N0", CultureInfo.InvariantCulture);
    public static string GuaranteeText => $"{GuaranteeDays}-day money-back guarantee";
}
