using Android.App;
using Android.Content.PM;
using Android.Graphics.Drawables;
using Android.OS;
using AndroidX.Core.View;
using AndroidColor = Android.Graphics.Color;

namespace OpenFit.Mobile;

[Activity(Theme = "@style/Maui.MainTheme", MainLauncher = true, Exported = true,
    ConfigurationChanges = ConfigChanges.ScreenSize | ConfigChanges.Orientation | ConfigChanges.UiMode |
        ConfigChanges.ScreenLayout | ConfigChanges.SmallestScreenSize | ConfigChanges.Density)]
public sealed class MainActivity : MauiAppCompatActivity
{
    protected override void OnCreate(Bundle? savedInstanceState)
    {
        base.OnCreate(savedInstanceState);
        // The WebView owns the app header and navigation.
        SupportActionBar?.Hide();
    }

    internal void ApplySystemBars(AndroidColor background, bool dark)
    {
        if (Window is not { } window) return;

        window.SetBackgroundDrawable(new ColorDrawable(background));
        if (OperatingSystem.IsAndroidVersionAtLeast(35))
        {
            // Transparent bars show the app background, including in three-button navigation.
            window.NavigationBarContrastEnforced = false;
        }
        else
        {
            window.SetStatusBarColor(background);
            window.SetNavigationBarColor(background);
        }

        if (WindowCompat.GetInsetsController(window, window.DecorView) is { } controller)
        {
            controller.AppearanceLightStatusBars = !dark;
            controller.AppearanceLightNavigationBars = !dark;
        }
    }
}
