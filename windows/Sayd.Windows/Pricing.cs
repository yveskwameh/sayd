namespace Sayd;

/// Prices and limits, the same numbers as Sayd/Pricing.swift on the Mac.
internal static class Pricing
{
    public const int ProMonthly = 6, ProYearly = 54, FoundingOnce = 79, FoundingPlaces = 500, FreeCloudWords = 4000, GuaranteeDays = 30;
    public static string FreeCloudWordsText => FreeCloudWords.ToString("N0", System.Globalization.CultureInfo.InvariantCulture);
}
