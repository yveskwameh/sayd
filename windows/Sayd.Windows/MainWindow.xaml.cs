using System;
using System.Diagnostics;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;

namespace Sayd;

public sealed partial class MainWindow : Window
{
    private readonly DispatcherTimer timer = new() { Interval = TimeSpan.FromSeconds(1) };

    public MainWindow()
    {
        InitializeComponent();
        // Same minimum size as the Mac window (tokens.json: 1000 x 680).
        AppWindow.Resize(new Windows.Graphics.SizeInt32(1000, 680));
        if (AppWindow.Presenter is OverlappedPresenter p)
        {
            p.PreferredMinimumWidth = 1000;
            p.PreferredMinimumHeight = 680;
        }
        timer.Tick += (_, _) => ShowMemory();
        timer.Start();
    }

    private void ShowMemory()
    {
        using var me = Process.GetCurrentProcess();
        me.Refresh();
        double mb(long b) => b / 1024.0 / 1024.0;
        MemoryText.Text = $"Memory: {mb(me.WorkingSet64):0} MB in use, {mb(me.PrivateMemorySize64):0} MB private";
    }
}
