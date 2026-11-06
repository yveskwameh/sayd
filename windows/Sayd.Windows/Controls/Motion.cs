using System;
using System.Numerics;
using Microsoft.UI.Composition;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;

namespace Sayd;

/// The Mac app's motion, rebuilt on Windows' composition layer (design-spec/SPEC.md):
/// SwiftUI spring(duration d, bounce b) = NaturalMotion spring with Period d and DampingRatio 1 - b.
/// Attach in XAML: local:Motion.Press="True" (Springy), local:Motion.Lift="True" (Springy with hover lift),
/// local:Motion.HoverLift="True" (cards), local:Motion.Rise="0.1" (appear from below after a delay), local:Motion.Field="True" (text fields).
public static class Motion
{
    public static bool ReducedMotion => !new Windows.UI.ViewManagement.UISettings().AnimationsEnabled;

    // MARK: Springs

    public static Visual VisualOf(UIElement e) => ElementCompositionPreview.GetElementVisual(e);

    public static void Spring(UIElement e, string property, Vector3 to, double duration, double bounce = 0, double delay = 0)
    {
        var v = VisualOf(e);
        if (ReducedMotion) { SetVector(v, property, to); return; }
        var a = v.Compositor.CreateSpringVector3Animation();
        a.FinalValue = to;
        a.Period = TimeSpan.FromSeconds(duration);
        a.DampingRatio = (float)Math.Clamp(1 - bounce, 0.05, 1);
        if (delay > 0) { a.DelayTime = TimeSpan.FromSeconds(delay); a.DelayBehavior = AnimationDelayBehavior.SetInitialValueBeforeDelay; }
        v.StartAnimation(property, a);
    }

    public static void SpringScalar(UIElement e, string property, float to, double duration, double bounce = 0, double delay = 0)
    {
        var v = VisualOf(e);
        if (ReducedMotion) { if (property == "Opacity") v.Opacity = to; return; }
        var a = v.Compositor.CreateSpringScalarAnimation();
        a.FinalValue = to;
        a.Period = TimeSpan.FromSeconds(duration);
        a.DampingRatio = (float)Math.Clamp(1 - bounce, 0.05, 1);
        if (delay > 0) { a.DelayTime = TimeSpan.FromSeconds(delay); a.DelayBehavior = AnimationDelayBehavior.SetInitialValueBeforeDelay; }
        v.StartAnimation(property, a);
    }

    /// easeOut / easeIn / easeInOut / linear with SwiftUI's curves.
    public static void Ease(UIElement e, string property, float to, double duration, string curve = "easeOut", double delay = 0)
    {
        var v = VisualOf(e);
        if (ReducedMotion) { if (property == "Opacity") v.Opacity = to; return; }
        var c = v.Compositor;
        CompositionEasingFunction ease = curve switch
        {
            "easeIn" => c.CreateCubicBezierEasingFunction(new Vector2(0.42f, 0), new Vector2(1, 1)),
            "easeInOut" => c.CreateCubicBezierEasingFunction(new Vector2(0.42f, 0), new Vector2(0.58f, 1)),
            "linear" => c.CreateLinearEasingFunction(),
            _ => c.CreateCubicBezierEasingFunction(new Vector2(0, 0), new Vector2(0.58f, 1)),
        };
        var a = c.CreateScalarKeyFrameAnimation();
        a.InsertKeyFrame(1, to, ease);
        a.Duration = TimeSpan.FromSeconds(Math.Max(duration, 0.001));
        if (delay > 0) a.DelayTime = TimeSpan.FromSeconds(delay);
        v.StartAnimation(property, a);
    }

    private static void SetVector(Visual v, string property, Vector3 to)
    {
        if (property == "Scale") v.Scale = to; else if (property == "Offset") v.Offset = to;
    }

    /// Scale effects in SwiftUI grow from the middle; composition grows from the top-left unless the centre point is set.
    private static void KeepCentred(FrameworkElement e)
    {
        void set() => VisualOf(e).CenterPoint = new Vector3((float)e.ActualWidth / 2, (float)e.ActualHeight / 2, 0);
        e.SizeChanged += (_, _) => set();
        e.Loaded += (_, _) => set();
    }

    // MARK: Springy (every pressable): pressed 0.94 and 85% opacity, spring(0.3, 0.45); with lift, hover 1.03 and a shadow, spring(0.3, 0.35)

    public static readonly DependencyProperty PressProperty =
        DependencyProperty.RegisterAttached("Press", typeof(bool), typeof(Motion), new PropertyMetadata(false, (d, e) => { if ((bool)e.NewValue) AttachSpringy((FrameworkElement)d, false); }));
    public static void SetPress(DependencyObject d, bool v) => d.SetValue(PressProperty, v);
    public static bool GetPress(DependencyObject d) => (bool)d.GetValue(PressProperty);

    public static readonly DependencyProperty LiftProperty =
        DependencyProperty.RegisterAttached("Lift", typeof(bool), typeof(Motion), new PropertyMetadata(false, (d, e) => { if ((bool)e.NewValue) AttachSpringy((FrameworkElement)d, true); }));
    public static void SetLift(DependencyObject d, bool v) => d.SetValue(LiftProperty, v);
    public static bool GetLift(DependencyObject d) => (bool)d.GetValue(LiftProperty);

    private static void AttachSpringy(FrameworkElement e, bool lift)
    {
        KeepCentred(e);
        bool pressed = false, hovering = false;
        Shadow? shadow = null;
        if (lift)
            e.Loaded += (_, _) =>
            {
                var host = Find(e, "ShadowHost") as FrameworkElement;
                double radius = host?.Parent is Grid g && g.Children.Count > 1 && g.Children[1] is Border b ? b.CornerRadius.TopLeft : 10;
                // Only solid shapes cast the lift shadow; an outline button has nothing to lift a shadow from.
                bool solid = e is Control ctl && ctl.Background is SolidColorBrush sb && sb.Color.A > 0;
                if (host != null && solid) shadow = new Shadow(host, radius, blur: 10, offsetY: 5);
            };
        void apply(double duration, double bounce)
        {
            float s = pressed ? 0.94f : (lift && hovering ? 1.03f : 1f);
            Spring(e, "Scale", new Vector3(s, s, 1), duration, bounce);
            SpringScalar(e, "Opacity", pressed ? 0.85f : 1f, duration, bounce);
            shadow?.To(lift && hovering && !pressed ? 0.14f : 0f, duration, bounce);
        }
        e.AddHandler(UIElement.PointerPressedEvent, new PointerEventHandler((_, _) => { pressed = true; apply(0.3, 0.45); }), true);
        e.AddHandler(UIElement.PointerReleasedEvent, new PointerEventHandler((_, _) => { pressed = false; apply(0.3, 0.45); }), true);
        e.AddHandler(UIElement.PointerCaptureLostEvent, new PointerEventHandler((_, _) => { if (pressed) { pressed = false; apply(0.3, 0.45); } }), true);
        e.PointerEntered += (_, _) => { hovering = true; apply(0.3, 0.35); };
        e.PointerExited += (_, _) => { hovering = false; pressed = false; apply(0.3, 0.35); };
        Cursor.SetHand(e);
    }

    // MARK: HoverLift (cards): hover 1.012 with a shadow black 10%, radius 18, y 10, spring(0.35, 0.3)

    public static readonly DependencyProperty HoverLiftProperty =
        DependencyProperty.RegisterAttached("HoverLift", typeof(bool), typeof(Motion), new PropertyMetadata(false, (d, e) => { if ((bool)e.NewValue) AttachHoverLift((FrameworkElement)d); }));
    public static void SetHoverLift(DependencyObject d, bool v) => d.SetValue(HoverLiftProperty, v);
    public static bool GetHoverLift(DependencyObject d) => (bool)d.GetValue(HoverLiftProperty);

    private static void AttachHoverLift(FrameworkElement e)
    {
        KeepCentred(e);
        Shadow? shadow = null;
        e.Loaded += (_, _) =>
        {
            if (Find(e, "ShadowHost") is FrameworkElement host)
                shadow = new Shadow(host, e is Border b ? b.CornerRadius.TopLeft : 16, blur: 18, offsetY: 10);
        };
        e.PointerEntered += (_, _) => { Spring(e, "Scale", new Vector3(1.012f, 1.012f, 1), 0.35, 0.3); shadow?.To(0.10f, 0.35, 0.3); };
        e.PointerExited += (_, _) => { Spring(e, "Scale", Vector3.One, 0.35, 0.3); shadow?.To(0f, 0.35, 0.3); };
    }

    // MARK: Rise: opacity 0, 22 pt lower, 97% size, then spring(0.55, 0.28) after the delay

    public static readonly DependencyProperty RiseProperty =
        DependencyProperty.RegisterAttached("Rise", typeof(double), typeof(Motion), new PropertyMetadata(-1.0, (d, e) => { if ((double)e.NewValue >= 0) AttachRise((FrameworkElement)d, (double)e.NewValue); }));
    public static void SetRise(DependencyObject d, double v) => d.SetValue(RiseProperty, v);
    public static double GetRise(DependencyObject d) => (double)d.GetValue(RiseProperty);

    private static void AttachRise(FrameworkElement e, double delay)
    {
        KeepCentred(e);
        e.Loaded += (_, _) =>
        {
            if (ReducedMotion) return;
            var v = VisualOf(e);
            ElementCompositionPreview.SetIsTranslationEnabled(e, true);
            v.Opacity = 0;
            v.Scale = new Vector3(0.97f, 0.97f, 1);
            v.Properties.InsertVector3("Translation", new Vector3(0, 22, 0));
            Spring(e, "Translation", Vector3.Zero, 0.55, 0.28, delay);
            Spring(e, "Scale", Vector3.One, 0.55, 0.28, delay);
            SpringScalar(e, "Opacity", 1, 0.55, 0.28, delay);
        };
    }

    // MARK: Field focus: border goes to accent, 2 pt, easeOut 0.15

    public static readonly DependencyProperty FieldProperty =
        DependencyProperty.RegisterAttached("Field", typeof(bool), typeof(Motion), new PropertyMetadata(false, (d, e) => { if ((bool)e.NewValue && d is TextBox t) AttachField(t); }));
    public static void SetField(DependencyObject d, bool v) => d.SetValue(FieldProperty, v);
    public static bool GetField(DependencyObject d) => (bool)d.GetValue(FieldProperty);

    private static void AttachField(TextBox t)
    {
        void placeholder()
        {
            if (Find(t, "PlaceholderTextContentPresenter") is UIElement p) p.Opacity = string.IsNullOrEmpty(t.Text) ? 1 : 0;
        }
        t.Loaded += (_, _) => placeholder();
        t.TextChanged += (_, _) => placeholder();
        t.GotFocus += (_, _) => { if (Find(t, "FocusRing") is UIElement r) Ease(r, "Opacity", 1, 0.15); };
        t.LostFocus += (_, _) => { if (Find(t, "FocusRing") is UIElement r) Ease(r, "Opacity", 0, 0.15); };
    }

    // MARK: Helpers

    public static DependencyObject? Find(DependencyObject root, string name)
    {
        int n = VisualTreeHelper.GetChildrenCount(root);
        for (int i = 0; i < n; i++)
        {
            var c = VisualTreeHelper.GetChild(root, i);
            if (c is FrameworkElement f && f.Name == name) return f;
            var deeper = Find(c, name);
            if (deeper != null) return deeper;
        }
        return null;
    }
}

/// The pointing hand on hover, like .pointerStyle(.link) on the Mac.
internal static class Cursor
{
    public static void SetHand(UIElement e)
    {
        var prop = typeof(UIElement).GetProperty("ProtectedCursor", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic);
        prop?.SetValue(e, Microsoft.UI.Input.InputSystemCursor.Create(Microsoft.UI.Input.InputSystemCursorShape.Hand));
    }
}

/// A soft drop shadow behind a rounded shape, drawn on the composition layer (SwiftUI .shadow: blur 2r, same offset).
internal sealed class Shadow
{
    private readonly DropShadow shadow;
    private readonly UIElement host;

    public Shadow(FrameworkElement host, double cornerRadius, double blur, double offsetY)
    {
        this.host = host;
        var c = Motion.VisualOf(host).Compositor;
        var layer = c.CreateLayerVisual();
        var sprite = c.CreateSpriteVisual();
        sprite.Brush = c.CreateColorBrush(Microsoft.UI.Colors.White);
        var clip = c.CreateRectangleClip();
        float r = (float)cornerRadius;
        clip.TopLeftRadius = clip.TopRightRadius = clip.BottomLeftRadius = clip.BottomRightRadius = new Vector2(r, r);
        sprite.Clip = clip;
        layer.Children.InsertAtTop(sprite);
        shadow = c.CreateDropShadow();
        shadow.Color = Microsoft.UI.Colors.Black;
        shadow.BlurRadius = (float)(blur * 2);
        shadow.Offset = new Vector3(0, (float)offsetY, 0);
        shadow.Opacity = 0;
        layer.Shadow = shadow;
        void size()
        {
            var s = new Vector2((float)host.ActualWidth, (float)host.ActualHeight);
            layer.Size = s; sprite.Size = s; clip.Right = s.X; clip.Bottom = s.Y;
        }
        host.SizeChanged += (_, _) => size();
        size();
        ElementCompositionPreview.SetElementChildVisual(host, layer);
    }

    public void To(float opacity, double duration, double bounce)
    {
        if (Motion.ReducedMotion) { shadow.Opacity = opacity; return; }
        var a = shadow.Compositor.CreateSpringScalarAnimation();
        a.FinalValue = opacity;
        a.Period = TimeSpan.FromSeconds(duration);
        a.DampingRatio = (float)Math.Clamp(1 - bounce, 0.05, 1);
        shadow.StartAnimation("Opacity", a);
    }
}
