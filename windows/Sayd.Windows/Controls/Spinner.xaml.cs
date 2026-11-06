using System;
using System.Numerics;
using Microsoft.UI.Composition;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Sayd;

public sealed partial class Spinner : UserControl
{
    public Spinner()
    {
        InitializeComponent();
        Loaded += (_, _) =>
        {
            var v = Motion.VisualOf(Root);
            v.CenterPoint = new Vector3(8, 8, 0);
            var a = v.Compositor.CreateScalarKeyFrameAnimation();
            a.InsertKeyFrame(0, 0);
            a.InsertKeyFrame(1, 360, v.Compositor.CreateLinearEasingFunction());
            a.Duration = TimeSpan.FromSeconds(0.8);
            a.IterationBehavior = AnimationIterationBehavior.Forever;
            v.StartAnimation("RotationAngleInDegrees", a);
        };
    }

    public Brush Color { set => Arc.Stroke = value; }
}
