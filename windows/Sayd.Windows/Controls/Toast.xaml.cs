using Microsoft.UI.Xaml.Controls;

namespace Sayd;

public sealed partial class Toast : UserControl
{
    private Shadow? shadow;

    public Toast()
    {
        InitializeComponent();
        Loaded += (_, _) => { shadow ??= new Shadow(ShadowHost, 20, blur: 14, offsetY: 8); shadow.To(0.18f, 0.01, 0); };
    }

    public string Text { get => Label.Text; set => Label.Text = value; }
}
