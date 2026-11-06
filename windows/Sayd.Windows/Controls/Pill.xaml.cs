using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Sayd;

public sealed partial class Pill : UserControl
{
    public Pill() { InitializeComponent(); }

    public string Icon { get => IconView.Icon; set => IconView.Icon = value; }
    public string Text { get => Label.Text; set => Label.Text = value; }
    public Brush IconBrush { set => IconView.Foreground = value; }
    public Brush Fill { set => Shape.Background = value; }
    public Brush TextBrush { set => Label.Foreground = value; }
}
