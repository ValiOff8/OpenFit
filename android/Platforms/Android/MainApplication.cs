using Android.App;
using Android.Runtime;

namespace OpenFit.Mobile;

[Application(Icon = "@mipmap/openfit_icon", RoundIcon = "@mipmap/openfit_icon")]
public sealed class MainApplication(IntPtr handle, JniHandleOwnership ownership) : MauiApplication(handle, ownership)
{
    protected override MauiApp CreateMauiApp() => MauiProgram.CreateMauiApp();
}
