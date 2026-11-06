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
    /// How far things move. The Mac uses press 0.94, lift 1.03, card 1.012, shadows 14% and 10%;
    /// Yves asked for a little subtler on 6 Nov 2026.
    public static class Subtle
    {
        public const float Press = 0.965f, PressOpacity = 0.9f, Lift = 1.015f, LiftShadow = 0.08f, Card = 1.006f, CardShadow = 0.06f;
    }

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

    /// The spring's progress curve (0 to 1) and how long it runs, for XAML key frames (widths, heights).
    public static (float[] progress, double seconds) CurveFor(double duration, double bounce) => Curve(duration, bounce);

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
            float s = pressed ? Subtle.Press : (lift && hovering ? Subtle.Lift : 1f);
            Spring(e, "Scale", new Vector3(s, s, 1), duration, bounce);
            FadeTo(e, pressed ? Subtle.PressOpacity : 1, 0.15);
            shadow?.To(lift && hovering && !pressed ? Subtle.LiftShadow : 0f, duration, bounce);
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
            if (Find(e, "ShadowHost") is FrameworkElement h && h.Parent is Grid g && g.Children.Count > 1 && g.Children[1] is Border b)
                shadow = new Shadow(h, b.CornerRadius.TopLeft, blur: 18, offsetY: 10);
        };
        e.PointerEntered += (_, _) => { Spring(e, "Scale", new Vector3(Subtle.Card, Subtle.Card, 1), 0.35, 0.3); shadow?.To(Subtle.CardShadow, 0.35, 0.3); };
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
            v.Properties.InsertVector3("Translation", new Vector3(0, 14, 0));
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
        Keep(t);
        t.Tick += (_, _) => { Release(t); run(); };
        t.Start();
    }

    /// Timers nothing else points to can be thrown away by .NET before they fire (the pill that never hid).
    /// Every timer is kept here while it runs.
    private static readonly System.Collections.Generic.HashSet<Microsoft.UI.Dispatching.DispatcherQueueTimer> Running = new();
    public static void Keep(Microsoft.UI.Dispatching.DispatcherQueueTimer t) => Running.Add(t);
    public static void Release(Microsoft.UI.Dispatching.DispatcherQueueTimer t) { t.Stop(); Running.Remove(t); }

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

/// A soft shadow under a rounded shape, drawn on the composition layer the way the Windows Community Toolkit's
/// AttachedCardShadow does it: the shadow's mask is the exact rounded rectangle, so it sits evenly under the shape.
/// It lives on an empty "ShadowHost" behind the shape, is only attached while showing, and springs like the Mac (blur 2r, same offset).
internal sealed class Shadow
{
    private readonly FrameworkElement host;
    private readonly float radius, blur, offsetY;
    private SpriteVisual? sprite;
    private ShapeVisual? shapes;
    private CompositionRoundedRectangleGeometry? geometry;
    private CompositionVisualSurface? surface;
    private DropShadow? drop;
    private float target;

    public Shadow(FrameworkElement host, double cornerRadius, double blur, double offsetY)
    {
        this.host = host; radius = (float)cornerRadius; this.blur = (float)blur; this.offsetY = (float)offsetY;
        host.SizeChanged += (_, _) => Size();
    }

    private void Attach()
    {
        if (sprite != null) return;
        var c = Motion.VisualOf(host).Compositor;
        geometry = c.CreateRoundedRectangleGeometry();
        geometry.CornerRadius = new Vector2(radius, radius);
        var shape = c.CreateSpriteShape(geometry);
        shape.FillBrush = c.CreateColorBrush(Microsoft.UI.Colors.Black);
        shapes = c.CreateShapeVisual();
        shapes.Shapes.Add(shape);
        surface = c.CreateVisualSurface();
        surface.SourceVisual = shapes;
        drop = c.CreateDropShadow();
        drop.Mask = c.CreateSurfaceBrush(surface);
        drop.Color = Microsoft.UI.Colors.Black;
        drop.BlurRadius = blur * 2;
        drop.Offset = new Vector3(0, offsetY, 0);
        drop.Opacity = 0;
        sprite = c.CreateSpriteVisual();
        sprite.Shadow = drop;
        Size();
        ElementCompositionPreview.SetElementChildVisual(host, sprite);
    }

    private void Size()
    {
        if (sprite == null) return;
        var s = new Vector2((float)host.ActualWidth, (float)host.ActualHeight);
        sprite.Size = s; shapes!.Size = s; geometry!.Size = s; surface!.SourceSize = s;
    }

    public void To(float opacity, double duration, double bounce)
    {
        target = opacity;
        if (opacity > 0) Attach();
        if (drop == null) return;
        if (Motion.ReducedMotion) { drop.Opacity = opacity; if (opacity == 0) Detach(); return; }
        var c = drop.Compositor;
        var batch = c.CreateScopedBatch(CompositionBatchTypes.Animation);
        // Opacity never springs: an overshoot below zero makes Windows draw a dark patch. Ease out over the spring's time instead.
        var a = c.CreateScalarKeyFrameAnimation();
        a.InsertKeyFrame(1, Math.Clamp(opacity, 0, 1), c.CreateCubicBezierEasingFunction(new Vector2(0, 0), new Vector2(0.58f, 1)));
        a.Duration = TimeSpan.FromSeconds(Math.Max(duration, 0.05));
        drop.StartAnimation("Opacity", a);
        batch.End();
        batch.Completed += (_, _) => host.DispatcherQueue.TryEnqueue(() => { if (target == 0) Detach(); });
    }

    private void Detach()
    {
        if (sprite == null) return;
        ElementCompositionPreview.SetElementChildVisual(host, null);
        sprite.Dispose(); shapes?.Dispose(); surface?.Dispose();
        sprite = null; shapes = null; geometry = null; surface = null; drop = null;
    }
}
