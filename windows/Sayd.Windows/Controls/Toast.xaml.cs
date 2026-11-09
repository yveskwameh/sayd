using Microsoft.UI.Xaml.Controls;

namespace Sayd;

public sealed partial class Toast : UserControl
{
    private Shadow? shadow;

    public Toast()
    {
        InitializeComponent();
        // No drop shadow on the toast (Yves, 9 Nov 2026).
    }

    public string Text { get => Label.Text; set => Label.Text = value; }
}
