using Android.App;
using Android.Content;
using Android.Content.PM;
using Android.Graphics.Drawables;
using AndroidX.Core.View;
using AndroidColor = Android.Graphics.Color;

namespace OpenFit.Mobile;

[Activity(Theme = "@style/Maui.MainTheme.NoActionBar", MainLauncher = true, Exported = true,
    ConfigurationChanges = ConfigChanges.ScreenSize | ConfigChanges.Orientation | ConfigChanges.UiMode |
        ConfigChanges.ScreenLayout | ConfigChanges.SmallestScreenSize | ConfigChanges.Density)]
public sealed class MainActivity : MauiAppCompatActivity
{
    private const int SaveChartRequest = 4401;
    private TaskCompletionSource<Android.Net.Uri?>? chartDestination;
    private WebBackCallback? webBack;

    private sealed class WebBackCallback(HybridWebView web) : AndroidX.Activity.OnBackPressedCallback(false)
    {
        public override void HandleOnBackPressed() => web.SendRawMessage("openfit:back");
    }

    internal void SetBackNavigation(HybridWebView web, bool enabled)
    {
        if (webBack is null)
        {
            webBack = new WebBackCallback(web);
            OnBackPressedDispatcher.AddCallback(this, webBack);
        }
        // Once ready, the WebView handles navigation and asks before leaving the app.
        webBack.Enabled = enabled;
    }

    public override void OnWindowFocusChanged(bool hasFocus)
    {
        base.OnWindowFocusChanged(hasFocus);
        if (hasFocus && Window?.DecorView is { } decor)
        {
            // MAUI calculates safe-area padding from the page bounds, which can still
            // reflect the background window during the first inset dispatch on return.
            decor.Post(() => ViewCompat.RequestApplyInsets(decor));
        }
    }

    internal async Task<Android.Net.Uri?> ChooseChartDestination(string fileName)
    {
        if (chartDestination is not null) throw new InvalidOperationException("The document picker is already open.");
        chartDestination = new(TaskCreationOptions.RunContinuationsAsynchronously);
        try
        {
            using var intent = new Intent(Intent.ActionCreateDocument);
            intent.AddCategory(Intent.CategoryOpenable);
            intent.SetType("image/png");
            intent.PutExtra(Intent.ExtraTitle, fileName);
            StartActivityForResult(intent, SaveChartRequest);
            return await chartDestination.Task;
        }
        finally { chartDestination = null; }
    }

    protected override void OnActivityResult(int requestCode, Result resultCode, Intent? data)
    {
        base.OnActivityResult(requestCode, resultCode, data);
        if (requestCode == SaveChartRequest)
            chartDestination?.TrySetResult(resultCode == Result.Ok ? data?.Data : null);
    }

    protected override void OnDestroy()
    {
        chartDestination?.TrySetResult(null);
        base.OnDestroy();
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
