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
    private const int DocumentRequest = 4401;
    private TaskCompletionSource<Android.Net.Uri?>? documentChoice;
    private WebBackCallback? webBack;

    private sealed class WebBackCallback(HybridWebView web) : AndroidX.Activity.OnBackPressedCallback(false)
    {
        public override void HandleOnBackPressed() => web.SendRawMessage("openfit:back");
    }

    internal void SetBackNavigation(HybridWebView web, bool enabled)
    {
        if (webBack is null)
        {
            webBack = new(web);
            OnBackPressedDispatcher.AddCallback(this, webBack);
        }
        // Once ready, the WebView handles navigation and asks before leaving the app.
        webBack.Enabled = enabled;
    }

    public override void OnWindowFocusChanged(bool hasFocus)
    {
        base.OnWindowFocusChanged(hasFocus);
        if (hasFocus && Window?.DecorView is Android.Views.View decor)
        {
            // MAUI calculates safe-area padding from the page bounds, which can still
            // reflect the background window during the first inset dispatch on return.
            decor.Post(() => ViewCompat.RequestApplyInsets(decor));
        }
    }

    internal async Task<Android.Net.Uri?> ChooseDocument(string mimeType, string? fileName = null)
    {
        if (documentChoice is not null) throw new InvalidOperationException("The document picker is already open.");
        documentChoice = new(TaskCreationOptions.RunContinuationsAsynchronously);
        try
        {
            using Intent intent = new(fileName is null ? Intent.ActionOpenDocument : Intent.ActionCreateDocument);
            intent.AddCategory(Intent.CategoryOpenable);
            intent.SetType(mimeType);
            if (fileName is not null) intent.PutExtra(Intent.ExtraTitle, fileName);
            StartActivityForResult(intent, DocumentRequest);
            return await documentChoice.Task;
        }
        finally { documentChoice = null; }
    }

    protected override void OnActivityResult(int requestCode, Result resultCode, Intent? data)
    {
        base.OnActivityResult(requestCode, resultCode, data);
        if (requestCode == DocumentRequest)
            documentChoice?.TrySetResult(resultCode == Result.Ok ? data?.Data : null);
    }

    protected override void OnDestroy()
    {
        documentChoice?.TrySetResult(null);
        _ = DataFile.ReleaseAsync();
        base.OnDestroy();
    }

    internal void ApplySystemBars(AndroidColor background, bool dark)
    {
        if (Window is not Android.Views.Window window) return;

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

        if (WindowCompat.GetInsetsController(window, window.DecorView) is WindowInsetsControllerCompat controller)
        {
            controller.AppearanceLightStatusBars = !dark;
            controller.AppearanceLightNavigationBars = !dark;
        }
    }
}
