using System;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;

namespace Sayd;

public sealed partial class GalleryWindow : Window
{
    public GalleryWindow()
    {
        InitializeComponent();
        var hwnd = WinRT.Interop.WindowNative.GetWindowHandle(this);
        double scale = Native.GetDpiForWindow(hwnd) / 96.0;
        AppWindow.Resize(new Windows.Graphics.SizeInt32((int)(1100 * scale), (int)(900 * scale)));
    }
}
