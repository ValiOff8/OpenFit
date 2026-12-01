using Android.App;
using Android.Content.PM;
using Android.OS;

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
}
