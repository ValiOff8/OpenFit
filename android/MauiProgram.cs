using Microsoft.Maui.Handlers;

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
        var web = new HybridWebView();
        var bridge = new ApiBridge();
        web.RawMessageReceived += async (_, args) =>
        {
            var response = await bridge.Request(args.Message);
            if (response is not null) web.Dispatcher.Dispatch(() => web.SendRawMessage(response));
        };
        return new Window(new ContentPage { Content = web, SafeAreaEdges = SafeAreaEdges.All }) { Title = "OpenFit" };
    }
}
