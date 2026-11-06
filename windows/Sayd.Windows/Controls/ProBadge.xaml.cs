using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace Sayd;

public sealed partial class ProBadge : UserControl
{
    public static readonly DependencyProperty LargeProperty =
        DependencyProperty.Register(nameof(Large), typeof(bool), typeof(ProBadge), new PropertyMetadata(false, (d, _) => ((ProBadge)d).Apply()));
    public bool Large { get => (bool)GetValue(LargeProperty); set => SetValue(LargeProperty, value); }

    public ProBadge() { InitializeComponent(); Apply(); }

    private void Apply()
    {
        if (Shape == null) return;
        Shape.Height = Large ? 26 : 19;
        Shape.CornerRadius = new CornerRadius(Large ? 13 : 9.5);
        Shape.Padding = new Thickness(Large ? 11 : 7, 0, Large ? 11 : 7, 0);
        Row.Spacing = Large ? 5 : 3;
        Spark.Size = Large ? 13 : 10;
        Label.FontSize = Large ? 13 : 10.5;
    }
}
