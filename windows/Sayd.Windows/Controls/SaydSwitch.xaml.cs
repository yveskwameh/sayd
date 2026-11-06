using System;
using System.Numerics;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Input;

namespace Sayd;

public sealed partial class SaydSwitch : UserControl
{
    private bool on, pressed, loaded;
    public event Action<bool>? Toggled;

    public bool IsOn { get => on; set { if (on == value) return; on = value; Apply(true); } }

    public SaydSwitch()
    {
        InitializeComponent();
        IsTabStop = true;
        ElementCompositionPreview.SetIsTranslationEnabled(Knob, true);
        Cursor.SetHand(Root);
        Loaded += (_, _) => { loaded = true; Apply(false); };
        Root.AddHandler(PointerPressedEvent, new PointerEventHandler((_, _) => { pressed = true; Apply(true); }), true);
        Root.PointerReleased += (_, _) => { pressed = false; on = !on; Apply(true); Toggled?.Invoke(on); };
        Root.PointerExited += (_, _) => { if (pressed) { pressed = false; Apply(true); } };
        KeyDown += (_, e) => { if (e.Key is Windows.System.VirtualKey.Space or Windows.System.VirtualKey.Enter) { on = !on; Apply(true); Toggled?.Invoke(on); } };
    }

    private void Apply(bool animate)
    {
        if (!loaded) return;
        float knobWidth = pressed ? 24 : 20;
        float x = on ? 40 - 2 - knobWidth - 2 : 0;
        // The knob widens toward the middle while pressed, as on the Mac.
        Knob.Width = knobWidth;
        if (animate)
        {
            Motion.Spring(Knob, "Translation", new Vector3(x, 0, 0), 0.32, 0.35);
            Motion.Ease(TrackOn, "Opacity", on ? 1 : 0, 0.2);
        }
        else
        {
            Motion.VisualOf(Knob).Properties.InsertVector3("Translation", new Vector3(x, 0, 0));
            Motion.VisualOf(TrackOn).Opacity = on ? 1 : 0;
        }
    }
}
