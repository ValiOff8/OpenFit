using Microsoft.Maui.Handlers;
using Microsoft.Maui.Platform;

namespace OpenFit.Mobile;

public static class MauiProgram
{
    public static MauiApp CreateMauiApp()
    {
        // The packaged UI uses its own origin. Keep Android file and content access disabled.
        HybridWebViewHandler.Mapper.AppendToMapping("OpenFitWebView", (handler, _) =>
        {
            handler.PlatformView.Settings.AllowFileAccess = false;
            handler.PlatformView.Settings.AllowContentAccess = false;
            handler.PlatformView.Settings.MixedContentMode = Android.Webkit.MixedContentHandling.NeverAllow;
        });
        return MauiApp.CreateBuilder().UseMauiApp<OpenFitApp>().Build();
    }
}

public sealed class OpenFitApp : Application
{
    protected override Window CreateWindow(IActivationState? activationState)
    {
        HybridWebView web = new();
        ContentPage page = new() { Content = web, SafeAreaEdges = SafeAreaEdges.All };
        web.RawMessageReceived += async (_, args) =>
        {
            string? message = args.Message;
            if (message is "openfit:back:enabled" or "openfit:back:disabled" or "openfit:leave")
            {
                web.Dispatcher.Dispatch(() =>
                {
                    if (Microsoft.Maui.ApplicationModel.Platform.CurrentActivity is not MainActivity activity) return;
                    if (message == "openfit:leave") activity.MoveTaskToBack(true);
                    else activity.SetBackNavigation(web, message == "openfit:back:enabled");
                });
                return;
            }

            const string appearancePrefix = "openfit:appearance:";
            if (message?.StartsWith(appearancePrefix, StringComparison.Ordinal) == true)
            {
                string[] appearance = message[appearancePrefix.Length..].Split(':', 2);
                if (appearance is ["light" or "dark", string hex] &&
                    hex.Length == 7 && hex[0] == '#' && hex[1..].All(Uri.IsHexDigit))
                {
                    Color background = Color.FromArgb(hex);
                    bool dark = appearance[0] == "dark";
                    page.Dispatcher.Dispatch(() =>
                    {
                        page.BackgroundColor = background;
                        if (Microsoft.Maui.ApplicationModel.Platform.CurrentActivity is MainActivity activity)
                            activity.ApplySystemBars(background.ToPlatform(), dark);
                    });
                }
                return;
            }

            string? response = await AppBridge.Request(message);
            if (response is not null) web.Dispatcher.Dispatch(() => web.SendRawMessage(response));
        };
        return new(page) { Title = "OpenFit" };
    }
}
