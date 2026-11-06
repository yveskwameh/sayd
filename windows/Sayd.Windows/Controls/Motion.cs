using System;
using System.Linq;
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

    public static Visual VisualOf(UIElement e) => VisualFor(e);

    // SwiftUI's spring(duration d, bounce b) is a damped spring with natural frequency w = 2 pi / d and damping ratio 1 - b.
    // Its curve is computed here frame by frame and played as key frames, so the motion matches the Mac exactly.
    private static (float[] progress, double seconds) Curve(double duration, double bounce)
    {
        double w = 2 * Math.PI / Math.Max(duration, 0.01);
        double z = Math.Clamp(1 - bounce, 0.01, 1);
        double x(double t)
        {
            if (z >= 0.999) return 1 - Math.Exp(-w * t) * (1 + w * t);
            double wd = w * Math.Sqrt(1 - z * z);
            return 1 - Math.Exp(-z * w * t) * (Math.Cos(wd * t) + z * w / wd * Math.Sin(wd * t));
        }
        // Run until the spring is within 0.1% of rest, as SwiftUI does; never longer than 3 s.
        double end = duration;
        for (double t = duration * 0.5; t < 3; t += 1 / 120.0) { end = t; if (Math.Abs(1 - x(t)) < 0.001 && Math.Abs(1 - x(t + 0.05)) < 0.001) break; }
        int n = Math.Max(2, (int)Math.Ceiling(end * 60));
        var p = new float[n + 1];
        for (int i = 0; i <= n; i++) p[i] = (float)x(end * i / n);
        p[n] = 1;
        return (p, end);
    }

    public static KeyFrameAnimation SpringAnimation(Compositor c, object to, double duration, double bounce, double delay = 0)
    {
        var (p, seconds) = Curve(duration, bounce);
        KeyFrameAnimation a;
        if (to is Vector3 v3) { var k = c.CreateVector3KeyFrameAnimation(); k.SetVector3Parameter("target", v3); a = k; }
        else { var k = c.CreateScalarKeyFrameAnimation(); k.SetScalarParameter("target", (float)to); a = k; }
        var linear = c.CreateLinearEasingFunction();
        for (int i = 1; i < p.Length; i++)
            a.InsertExpressionKeyFrame(i / (float)(p.Length - 1),
                $"this.StartingValue + (target - this.StartingValue) * {p[i].ToString(System.Globalization.CultureInfo.InvariantCulture)}", linear);
        a.Duration = TimeSpan.FromSeconds(seconds);
        if (delay > 0) { a.DelayTime = TimeSpan.FromSeconds(delay); a.DelayBehavior = AnimationDelayBehavior.SetInitialValueBeforeDelay; }
        return a;
    }

    public static void Spring(UIElement e, string property, Vector3 to, double duration, double bounce = 0, double delay = 0)
    {
        var v = VisualOf(e);
        if (ReducedMotion) { if (property == "Translation") v.Properties.InsertVector3("Translation", to); else SetVector(v, property, to); return; }
        v.StartAnimation(property, SpringAnimation(v.Compositor, to, duration, bounce, delay));
    }

    public static void SpringScalar(UIElement e, string property, float to, double duration, double bounce = 0, double delay = 0)
    {
        var v = VisualOf(e);
        if (ReducedMotion) { if (property == "Opacity") v.Opacity = to; return; }
        v.StartAnimation(property, SpringAnimation(v.Compositor, to, duration, bounce, delay));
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
            FadeTo(e, pressed ? 0.85 : 1, 0.15);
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
            After(e, delay, () => FadeTo(e, 1, 0.35));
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
        t.GotFocus += (_, _) => { if (Find(t, "FocusRing") is UIElement r) FadeTo(r, 1, 0.15); };
        t.LostFocus += (_, _) => { if (Find(t, "FocusRing") is UIElement r) FadeTo(r, 0, 0.15); };
    }

    // MARK: Helpers

    /// Fades through the element's own Opacity, which XAML owns, with a short transition.
    /// Elements whose composition visual Sayd animates (springy buttons, cards, rising content) must fade on that visual;
    /// Windows refuses XAML's OpacityTransition on them.
    private static readonly System.Runtime.CompilerServices.ConditionalWeakTable<UIElement, object> composed = new();

    public static Visual VisualFor(UIElement e)
    {
        composed.TryAdd(e, true);
        return ElementCompositionPreview.GetElementVisual(e);
    }

    public static void FadeTo(UIElement e, double opacity, double seconds)
    {
        if (composed.TryGetValue(e, out _)) { Ease(e, "Opacity", (float)opacity, seconds); return; }
        e.OpacityTransition = ReducedMotion ? null : new ScalarTransition { Duration = TimeSpan.FromSeconds(seconds) };
        e.Opacity = opacity;
    }

    public static void After(FrameworkElement e, double seconds, Action run)
    {
        if (seconds <= 0) { run(); return; }
        var t = e.DispatcherQueue.CreateTimer();
        t.Interval = TimeSpan.FromSeconds(seconds);
        t.IsRepeating = false;
        t.Tick += (_, _) => run();
        t.Start();
    }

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
/// It is only attached while it is visible, and removed again once it has faded out, so nothing lingers.
internal sealed class Shadow
{
    private readonly FrameworkElement host;
    private readonly double cornerRadius, blur, offsetY;
    private LayerVisual? layer;
    private DropShadow? shadow;
    private float target;

    public Shadow(FrameworkElement host, double cornerRadius, double blur, double offsetY)
    {
        this.host = host; this.cornerRadius = cornerRadius; this.blur = blur; this.offsetY = offsetY;
        host.SizeChanged += (_, _) => Size();
    }

    private void Attach()
    {
        if (layer != null) return;
        var c = Motion.VisualOf(host).Compositor;
        layer = c.CreateLayerVisual();
        var sprite = c.CreateSpriteVisual();
        sprite.Brush = c.CreateColorBrush(Microsoft.UI.Colors.White);
        sprite.RelativeSizeAdjustment = Vector2.One;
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
        Size();
        ElementCompositionPreview.SetElementChildVisual(host, layer);
    }

    private void Size()
    {
        if (layer == null) return;
        var s = new Vector2((float)host.ActualWidth, (float)host.ActualHeight);
        layer.Size = s;
        if (layer.Children.FirstOrDefault() is SpriteVisual sp && sp.Clip is RectangleClip clip) { clip.Right = s.X; clip.Bottom = s.Y; }
    }

    public void To(float opacity, double duration, double bounce)
    {
        target = opacity;
        if (opacity > 0) Attach();
        if (shadow == null) return;
        if (Motion.ReducedMotion) { shadow.Opacity = opacity; if (opacity == 0) Detach(); return; }
        var c = shadow.Compositor;
        var batch = c.CreateScopedBatch(CompositionBatchTypes.Animation);
        shadow.StartAnimation("Opacity", Motion.SpringAnimation(c, opacity, duration, bounce));
        batch.End();
        batch.Completed += (_, _) => host.DispatcherQueue.TryEnqueue(() => { if (target == 0) Detach(); });
    }

    private void Detach()
    {
        if (layer == null) return;
        ElementCompositionPreview.SetElementChildVisual(host, null);
        layer.Dispose();
        layer = null; shadow = null;
    }
}
