# Third-party components and notices

OpenFit is licensed under the [MIT License](LICENSE), copyright (c) 2026 ValiOff8. Third-party components retain their own copyrights and licenses.

This inventory records the npm lockfile and locally restored NuGet packages on 2026-12-03. It covers both the offline and self-hosted editions, including build and test dependencies. A listed dependency is not necessarily included in every release artifact.

License expressions are taken from `package-lock.json` and the restored NuGet packages' `.nuspec` metadata. The upstream packages' license texts and bundled third-party notices describe the terms for their contents.

## Direct JavaScript dependencies

Versions below are resolved versions from [package-lock.json](package-lock.json). The declarations are in [package.json](package.json).

| Component | Version | Use | License |
| --- | --- | --- | --- |
| [@serenity-kit/opaque](https://www.npmjs.com/package/@serenity-kit/opaque/v/1.1.0) | 1.1.0 | OPAQUE authentication in the self-hosted client and server worker | MIT |
| [vue](https://www.npmjs.com/package/vue/v/3.5.46) | 3.5.46 | Frontend UI in both editions | MIT |
| [@playwright/test](https://www.npmjs.com/package/@playwright/test/v/1.60.0) | 1.60.0 | Browser and integration tests | Apache-2.0 |
| [@types/node](https://www.npmjs.com/package/@types/node/v/24.19.4) | 24.19.4 | Node.js type definitions for development | MIT |
| [@vitejs/plugin-vue](https://www.npmjs.com/package/@vitejs/plugin-vue/v/6.0.1) | 6.0.1 | Vue compilation during builds | MIT |
| [typescript](https://www.npmjs.com/package/typescript/v/5.9.3) | 5.9.3 | Type checking during development and builds | Apache-2.0 |
| [vite](https://www.npmjs.com/package/vite/v/7.3.8) | 7.3.8 | Frontend development server and production builds | MIT |
| [vue-tsc](https://www.npmjs.com/package/vue-tsc/v/3.2.9) | 3.2.9 | Vue and TypeScript type checking | MIT |

## .NET and Android dependencies

The direct NuGet references are `Microsoft.Maui.Controls` 10.0.110 (MIT) in [the Android project](android/OpenFit.Android.csproj) and `Npgsql` 10.0.4 (PostgreSQL) in [the server project](server/OpenFit.Api.csproj). Both target .NET 10; the Android app uses .NET MAUI.

The restored Android graph also includes Microsoft.Extensions, AndroidX, Material Components, Gson, Glide, Kotlin, coroutines, serialization, annotations and Tink. The binding packages often declare multiple licenses: for example, `MIT AND Apache-2.0` covers the binding and upstream library. Glide packages additionally declare `BSD-2-Clause`.

<details>
<summary>Resolved NuGet packages and declared licenses</summary>

This is a restore snapshot, not an inventory extracted from an APK. Runtime packs, SDK workloads and operating-system components are outside this table. Package links open the corresponding license information.

| Package | Version | Project | Declared license |
| --- | --- | --- | --- |
| [GoogleGson](https://www.nuget.org/packages/GoogleGson/2.13.1.1/License) | 2.13.1.1 | Android | MIT AND Apache-2.0 |
| [Microsoft.Extensions.Configuration](https://www.nuget.org/packages/Microsoft.Extensions.Configuration/10.0.0/License) | 10.0.0 | Android | MIT |
| [Microsoft.Extensions.Configuration.Abstractions](https://www.nuget.org/packages/Microsoft.Extensions.Configuration.Abstractions/10.0.0/License) | 10.0.0 | Android | MIT |
| [Microsoft.Extensions.DependencyInjection](https://www.nuget.org/packages/Microsoft.Extensions.DependencyInjection/10.0.0/License) | 10.0.0 | Android | MIT |
| [Microsoft.Extensions.DependencyInjection.Abstractions](https://www.nuget.org/packages/Microsoft.Extensions.DependencyInjection.Abstractions/10.0.0/License) | 10.0.0 | Android | MIT |
| [Microsoft.Extensions.Diagnostics.Abstractions](https://www.nuget.org/packages/Microsoft.Extensions.Diagnostics.Abstractions/10.0.0/License) | 10.0.0 | Android | MIT |
| [Microsoft.Extensions.FileProviders.Abstractions](https://www.nuget.org/packages/Microsoft.Extensions.FileProviders.Abstractions/10.0.0/License) | 10.0.0 | Android | MIT |
| [Microsoft.Extensions.Hosting.Abstractions](https://www.nuget.org/packages/Microsoft.Extensions.Hosting.Abstractions/10.0.0/License) | 10.0.0 | Android | MIT |
| [Microsoft.Extensions.Logging](https://www.nuget.org/packages/Microsoft.Extensions.Logging/10.0.0/License) | 10.0.0 | Android | MIT |
| [Microsoft.Extensions.Logging.Abstractions](https://www.nuget.org/packages/Microsoft.Extensions.Logging.Abstractions/10.0.0/License) | 10.0.0 | Android | MIT |
| [Microsoft.Extensions.Options](https://www.nuget.org/packages/Microsoft.Extensions.Options/10.0.0/License) | 10.0.0 | Android | MIT |
| [Microsoft.Extensions.Primitives](https://www.nuget.org/packages/Microsoft.Extensions.Primitives/10.0.0/License) | 10.0.0 | Android | MIT |
| [Microsoft.Maui.Controls](https://www.nuget.org/packages/Microsoft.Maui.Controls/10.0.110/License) | 10.0.110 | Android | MIT |
| [Microsoft.Maui.Controls.Build.Tasks](https://www.nuget.org/packages/Microsoft.Maui.Controls.Build.Tasks/10.0.110/License) | 10.0.110 | Android | MIT |
| [Microsoft.Maui.Controls.Core](https://www.nuget.org/packages/Microsoft.Maui.Controls.Core/10.0.110/License) | 10.0.110 | Android | MIT |
| [Microsoft.Maui.Controls.Xaml](https://www.nuget.org/packages/Microsoft.Maui.Controls.Xaml/10.0.110/License) | 10.0.110 | Android | MIT |
| [Microsoft.Maui.Core](https://www.nuget.org/packages/Microsoft.Maui.Core/10.0.110/License) | 10.0.110 | Android | MIT |
| [Microsoft.Maui.Essentials](https://www.nuget.org/packages/Microsoft.Maui.Essentials/10.0.110/License) | 10.0.110 | Android | MIT |
| [Microsoft.Maui.Graphics](https://www.nuget.org/packages/Microsoft.Maui.Graphics/10.0.110/License) | 10.0.110 | Android | MIT |
| [Microsoft.Maui.Resizetizer](https://www.nuget.org/packages/Microsoft.Maui.Resizetizer/10.0.110/License) | 10.0.110 | Android | MIT |
| [Microsoft.NET.ILLink.Tasks](https://www.nuget.org/packages/Microsoft.NET.ILLink.Tasks/10.0.13/License) | 10.0.13 | Android | MIT |
| [Xamarin.Android.Glide](https://www.nuget.org/packages/Xamarin.Android.Glide/4.16.0.14/License) | 4.16.0.14 | Android | MIT AND BSD-2-Clause AND Apache-2.0 |
| [Xamarin.Android.Glide.Annotations](https://www.nuget.org/packages/Xamarin.Android.Glide.Annotations/4.16.0.14/License) | 4.16.0.14 | Android | MIT AND BSD-2-Clause AND Apache-2.0 |
| [Xamarin.Android.Glide.DiskLruCache](https://www.nuget.org/packages/Xamarin.Android.Glide.DiskLruCache/4.16.0.14/License) | 4.16.0.14 | Android | MIT AND BSD-2-Clause AND Apache-2.0 |
| [Xamarin.Android.Glide.GifDecoder](https://www.nuget.org/packages/Xamarin.Android.Glide.GifDecoder/4.16.0.14/License) | 4.16.0.14 | Android | MIT AND BSD-2-Clause AND Apache-2.0 |
| [Xamarin.AndroidX.Activity](https://www.nuget.org/packages/Xamarin.AndroidX.Activity/1.10.1.3/License) | 1.10.1.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Activity.Ktx](https://www.nuget.org/packages/Xamarin.AndroidX.Activity.Ktx/1.10.1.3/License) | 1.10.1.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Annotation](https://www.nuget.org/packages/Xamarin.AndroidX.Annotation/1.9.1.5/License) | 1.9.1.5 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Annotation.Experimental](https://www.nuget.org/packages/Xamarin.AndroidX.Annotation.Experimental/1.5.1.1/License) | 1.5.1.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Annotation.Jvm](https://www.nuget.org/packages/Xamarin.AndroidX.Annotation.Jvm/1.9.1.5/License) | 1.9.1.5 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.AppCompat](https://www.nuget.org/packages/Xamarin.AndroidX.AppCompat/1.7.1.1/License) | 1.7.1.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.AppCompat.AppCompatResources](https://www.nuget.org/packages/Xamarin.AndroidX.AppCompat.AppCompatResources/1.7.1.1/License) | 1.7.1.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Arch.Core.Common](https://www.nuget.org/packages/Xamarin.AndroidX.Arch.Core.Common/2.2.0.18/License) | 2.2.0.18 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Arch.Core.Runtime](https://www.nuget.org/packages/Xamarin.AndroidX.Arch.Core.Runtime/2.2.0.18/License) | 2.2.0.18 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Browser](https://www.nuget.org/packages/Xamarin.AndroidX.Browser/1.8.0.11/License) | 1.8.0.11 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.CardView](https://www.nuget.org/packages/Xamarin.AndroidX.CardView/1.0.0.36/License) | 1.0.0.36 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Collection](https://www.nuget.org/packages/Xamarin.AndroidX.Collection/1.5.0.3/License) | 1.5.0.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Collection.Jvm](https://www.nuget.org/packages/Xamarin.AndroidX.Collection.Jvm/1.5.0.3/License) | 1.5.0.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Collection.Ktx](https://www.nuget.org/packages/Xamarin.AndroidX.Collection.Ktx/1.5.0.3/License) | 1.5.0.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Concurrent.Futures](https://www.nuget.org/packages/Xamarin.AndroidX.Concurrent.Futures/1.3.0.1/License) | 1.3.0.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.ConstraintLayout](https://www.nuget.org/packages/Xamarin.AndroidX.ConstraintLayout/2.2.1.3/License) | 2.2.1.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.ConstraintLayout.Core](https://www.nuget.org/packages/Xamarin.AndroidX.ConstraintLayout.Core/1.1.1.3/License) | 1.1.1.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.CoordinatorLayout](https://www.nuget.org/packages/Xamarin.AndroidX.CoordinatorLayout/1.3.0.3/License) | 1.3.0.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Core](https://www.nuget.org/packages/Xamarin.AndroidX.Core/1.16.0.3/License) | 1.16.0.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Core.Core.Ktx](https://www.nuget.org/packages/Xamarin.AndroidX.Core.Core.Ktx/1.16.0.3/License) | 1.16.0.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Core.ViewTree](https://www.nuget.org/packages/Xamarin.AndroidX.Core.ViewTree/1.0.0.3/License) | 1.0.0.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.CursorAdapter](https://www.nuget.org/packages/Xamarin.AndroidX.CursorAdapter/1.0.0.34/License) | 1.0.0.34 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.CustomView](https://www.nuget.org/packages/Xamarin.AndroidX.CustomView/1.2.0.1/License) | 1.2.0.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.CustomView.PoolingContainer](https://www.nuget.org/packages/Xamarin.AndroidX.CustomView.PoolingContainer/1.1.0.1/License) | 1.1.0.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.DrawerLayout](https://www.nuget.org/packages/Xamarin.AndroidX.DrawerLayout/1.2.0.18/License) | 1.2.0.18 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.DynamicAnimation](https://www.nuget.org/packages/Xamarin.AndroidX.DynamicAnimation/1.1.0.3/License) | 1.1.0.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Emoji2](https://www.nuget.org/packages/Xamarin.AndroidX.Emoji2/1.5.0.6/License) | 1.5.0.6 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Emoji2.ViewsHelper](https://www.nuget.org/packages/Xamarin.AndroidX.Emoji2.ViewsHelper/1.5.0.6/License) | 1.5.0.6 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.ExifInterface](https://www.nuget.org/packages/Xamarin.AndroidX.ExifInterface/1.4.1.1/License) | 1.4.1.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Fragment](https://www.nuget.org/packages/Xamarin.AndroidX.Fragment/1.8.8.1/License) | 1.8.8.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Fragment.Ktx](https://www.nuget.org/packages/Xamarin.AndroidX.Fragment.Ktx/1.8.8.1/License) | 1.8.8.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Interpolator](https://www.nuget.org/packages/Xamarin.AndroidX.Interpolator/1.0.0.34/License) | 1.0.0.34 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.Common](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Common/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.Common.Jvm](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Common.Jvm/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.LiveData](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.LiveData/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.LiveData.Core](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.LiveData.Core/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.LiveData.Core.Ktx](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.LiveData.Core.Ktx/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.Process](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Process/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.Runtime](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Runtime/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.Runtime.Android](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Runtime.Android/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.Runtime.Ktx](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Runtime.Ktx/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.Runtime.Ktx.Android](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Runtime.Ktx.Android/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.ViewModel](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.ViewModel/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.ViewModel.Android](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.ViewModel.Android/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.ViewModel.Ktx](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.ViewModel.Ktx/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.ViewModelSavedState](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.ViewModelSavedState/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Lifecycle.ViewModelSavedState.Android](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.ViewModelSavedState.Android/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Loader](https://www.nuget.org/packages/Xamarin.AndroidX.Loader/1.1.0.34/License) | 1.1.0.34 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Navigation.Common](https://www.nuget.org/packages/Xamarin.AndroidX.Navigation.Common/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Navigation.Common.Android](https://www.nuget.org/packages/Xamarin.AndroidX.Navigation.Common.Android/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Navigation.Fragment](https://www.nuget.org/packages/Xamarin.AndroidX.Navigation.Fragment/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Navigation.Runtime](https://www.nuget.org/packages/Xamarin.AndroidX.Navigation.Runtime/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Navigation.Runtime.Android](https://www.nuget.org/packages/Xamarin.AndroidX.Navigation.Runtime.Android/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Navigation.UI](https://www.nuget.org/packages/Xamarin.AndroidX.Navigation.UI/2.9.2.1/License) | 2.9.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.ProfileInstaller.ProfileInstaller](https://www.nuget.org/packages/Xamarin.AndroidX.ProfileInstaller.ProfileInstaller/1.4.1.5/License) | 1.4.1.5 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.RecyclerView](https://www.nuget.org/packages/Xamarin.AndroidX.RecyclerView/1.4.0.3/License) | 1.4.0.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.ResourceInspection.Annotation](https://www.nuget.org/packages/Xamarin.AndroidX.ResourceInspection.Annotation/1.0.1.22/License) | 1.0.1.22 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.SavedState](https://www.nuget.org/packages/Xamarin.AndroidX.SavedState/1.3.1.1/License) | 1.3.1.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.SavedState.SavedState.Android](https://www.nuget.org/packages/Xamarin.AndroidX.SavedState.SavedState.Android/1.3.1.1/License) | 1.3.1.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.SavedState.SavedState.Ktx](https://www.nuget.org/packages/Xamarin.AndroidX.SavedState.SavedState.Ktx/1.3.1.1/License) | 1.3.1.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Security.SecurityCrypto](https://www.nuget.org/packages/Xamarin.AndroidX.Security.SecurityCrypto/1.1.0.4-alpha07/License) | 1.1.0.4-alpha07 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.SlidingPaneLayout](https://www.nuget.org/packages/Xamarin.AndroidX.SlidingPaneLayout/1.2.0.22/License) | 1.2.0.22 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Startup.StartupRuntime](https://www.nuget.org/packages/Xamarin.AndroidX.Startup.StartupRuntime/1.2.0.5/License) | 1.2.0.5 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.SwipeRefreshLayout](https://www.nuget.org/packages/Xamarin.AndroidX.SwipeRefreshLayout/1.1.0.29/License) | 1.1.0.29 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Tracing.Tracing](https://www.nuget.org/packages/Xamarin.AndroidX.Tracing.Tracing/1.3.0.1/License) | 1.3.0.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Tracing.Tracing.Android](https://www.nuget.org/packages/Xamarin.AndroidX.Tracing.Tracing.Android/1.3.0.1/License) | 1.3.0.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Transition](https://www.nuget.org/packages/Xamarin.AndroidX.Transition/1.6.0.1/License) | 1.6.0.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.VectorDrawable](https://www.nuget.org/packages/Xamarin.AndroidX.VectorDrawable/1.2.0.8/License) | 1.2.0.8 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.VectorDrawable.Animated](https://www.nuget.org/packages/Xamarin.AndroidX.VectorDrawable.Animated/1.2.0.8/License) | 1.2.0.8 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.VersionedParcelable](https://www.nuget.org/packages/Xamarin.AndroidX.VersionedParcelable/1.2.1.3/License) | 1.2.1.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.ViewPager](https://www.nuget.org/packages/Xamarin.AndroidX.ViewPager/1.1.0.4/License) | 1.1.0.4 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.ViewPager2](https://www.nuget.org/packages/Xamarin.AndroidX.ViewPager2/1.1.0.8/License) | 1.1.0.8 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Window](https://www.nuget.org/packages/Xamarin.AndroidX.Window/1.4.0.1/License) | 1.4.0.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Window.WindowCore](https://www.nuget.org/packages/Xamarin.AndroidX.Window.WindowCore/1.4.0.1/License) | 1.4.0.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.AndroidX.Window.WindowCore.Jvm](https://www.nuget.org/packages/Xamarin.AndroidX.Window.WindowCore.Jvm/1.4.0.1/License) | 1.4.0.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.Google.Android.Material](https://www.nuget.org/packages/Xamarin.Google.Android.Material/1.12.0.5/License) | 1.12.0.5 | Android | MIT AND Apache-2.0 |
| [Xamarin.Google.Code.FindBugs.JSR305](https://www.nuget.org/packages/Xamarin.Google.Code.FindBugs.JSR305/3.0.2.21/License) | 3.0.2.21 | Android | MIT AND Apache-2.0 |
| [Xamarin.Google.Crypto.Tink.Android](https://www.nuget.org/packages/Xamarin.Google.Crypto.Tink.Android/1.18.0.1/License) | 1.18.0.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.Google.ErrorProne.Annotations](https://www.nuget.org/packages/Xamarin.Google.ErrorProne.Annotations/2.41.0.1/License) | 2.41.0.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.Google.Guava.ListenableFuture](https://www.nuget.org/packages/Xamarin.Google.Guava.ListenableFuture/1.0.0.29/License) | 1.0.0.29 | Android | MIT AND Apache-2.0 |
| [Xamarin.Jetbrains.Annotations](https://www.nuget.org/packages/Xamarin.Jetbrains.Annotations/26.0.2.3/License) | 26.0.2.3 | Android | MIT AND Apache-2.0 |
| [Xamarin.JSpecify](https://www.nuget.org/packages/Xamarin.JSpecify/1.0.0.4/License) | 1.0.0.4 | Android | MIT AND Apache-2.0 |
| [Xamarin.Kotlin.StdLib](https://www.nuget.org/packages/Xamarin.Kotlin.StdLib/2.2.0.1/License) | 2.2.0.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.KotlinX.Coroutines.Android](https://www.nuget.org/packages/Xamarin.KotlinX.Coroutines.Android/1.10.2.1/License) | 1.10.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.KotlinX.Coroutines.Core](https://www.nuget.org/packages/Xamarin.KotlinX.Coroutines.Core/1.10.2.1/License) | 1.10.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.KotlinX.Coroutines.Core.Jvm](https://www.nuget.org/packages/Xamarin.KotlinX.Coroutines.Core.Jvm/1.10.2.1/License) | 1.10.2.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.KotlinX.Serialization.Core](https://www.nuget.org/packages/Xamarin.KotlinX.Serialization.Core/1.9.0.1/License) | 1.9.0.1 | Android | MIT AND Apache-2.0 |
| [Xamarin.KotlinX.Serialization.Core.Jvm](https://www.nuget.org/packages/Xamarin.KotlinX.Serialization.Core.Jvm/1.9.0.1/License) | 1.9.0.1 | Android | MIT AND Apache-2.0 |
| [Npgsql](https://www.nuget.org/packages/Npgsql/10.0.4/License) | 10.0.4 | Server | PostgreSQL |

</details>

## Transitive JavaScript dependencies

The following table includes all remaining lockfile entries, including optional packages for other operating systems and CPU architectures. `Development` denotes packages marked `dev` in the lockfile. Nested paths identify separately resolved copies.

<details>
<summary>Resolved transitive npm packages and declared licenses</summary>

| Package | Version | Dependency use | Declared license |
| --- | --- | --- | --- |
| `@babel/helper-string-parser` | 7.29.15 | Runtime | MIT |
| `@babel/helper-validator-identifier` | 7.29.7 | Runtime | MIT |
| `@babel/parser` | 7.29.15 | Runtime | MIT |
| `@babel/types` | 7.29.15 | Runtime | MIT |
| `@esbuild/aix-ppc64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/android-arm` | 0.28.2 | Development; optional | MIT |
| `@esbuild/android-arm64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/android-x64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/darwin-arm64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/darwin-x64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/freebsd-arm64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/freebsd-x64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/linux-arm` | 0.28.2 | Development; optional | MIT |
| `@esbuild/linux-arm64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/linux-ia32` | 0.28.2 | Development; optional | MIT |
| `@esbuild/linux-loong64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/linux-mips64el` | 0.28.2 | Development; optional | MIT |
| `@esbuild/linux-ppc64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/linux-riscv64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/linux-s390x` | 0.28.2 | Development; optional | MIT |
| `@esbuild/linux-x64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/netbsd-arm64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/netbsd-x64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/openbsd-arm64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/openbsd-x64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/openharmony-arm64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/sunos-x64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/win32-arm64` | 0.28.2 | Development; optional | MIT |
| `@esbuild/win32-ia32` | 0.28.2 | Development; optional | MIT |
| `@esbuild/win32-x64` | 0.28.2 | Development; optional | MIT |
| `@jridgewell/sourcemap-codec` | 1.6.0 | Runtime | MIT |
| `@rolldown/pluginutils` | 1.0.0-beta.29 | Development | MIT |
| `@rollup/rollup-android-arm-eabi` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-android-arm64` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-android-x64` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-darwin-arm64` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-darwin-x64` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-freebsd-arm64` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-freebsd-x64` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-linux-arm-gnueabihf` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-linux-arm-musleabihf` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-linux-arm64-gnu` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-linux-arm64-musl` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-linux-loong64-gnu` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-linux-loong64-musl` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-linux-ppc64-gnu` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-linux-ppc64-musl` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-linux-riscv64-gnu` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-linux-riscv64-musl` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-linux-s390x-gnu` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-linux-x64-gnu` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-linux-x64-musl` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-openbsd-x64` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-openharmony-arm64` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-win32-arm64-msvc` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-win32-ia32-msvc` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-win32-x64-gnu` | 4.69.2 | Development; optional | MIT |
| `@rollup/rollup-win32-x64-msvc` | 4.69.2 | Development; optional | MIT |
| `@types/estree` | 1.0.11 | Development | MIT |
| `@volar/language-core` | 2.4.28 | Development | MIT |
| `@volar/source-map` | 2.4.28 | Development | MIT |
| `@volar/typescript` | 2.4.28 | Development | MIT |
| `@vue/compiler-core` | 3.5.46 | Runtime | MIT |
| `@vue/compiler-dom` | 3.5.46 | Runtime | MIT |
| `@vue/compiler-sfc` | 3.5.46 | Runtime | MIT |
| `@vue/compiler-ssr` | 3.5.46 | Runtime | MIT |
| `@vue/language-core` | 3.2.9 | Development | MIT |
| `@vue/reactivity` | 3.5.46 | Runtime | MIT |
| `@vue/runtime-core` | 3.5.46 | Runtime | MIT |
| `@vue/runtime-dom` | 3.5.46 | Runtime | MIT |
| `@vue/server-renderer` | 3.5.46 | Runtime | MIT |
| `@vue/shared` | 3.5.46 | Runtime | MIT |
| `alien-signals` | 3.2.1 | Development | MIT |
| `csstype` | 3.2.4 | Runtime | MIT |
| `entities` | 7.0.1 | Runtime | BSD-2-Clause |
| `esbuild` | 0.28.2 | Development | MIT |
| `estree-walker` | 2.0.2 | Runtime | MIT |
| `fdir` | 6.5.0 | Development | MIT |
| `fsevents` | 2.3.2 | Development; optional | MIT |
| `magic-string` | 0.30.21 | Runtime | MIT |
| `muggle-string` | 0.4.1 | Development | MIT |
| `nanoid` | 3.3.20 | Runtime | MIT |
| `path-browserify` | 1.0.1 | Development | MIT |
| `picocolors` | 1.1.1 | Runtime | ISC |
| `picomatch` | 4.0.7 | Development | MIT |
| `playwright` | 1.60.0 | Development | Apache-2.0 |
| `playwright-core` | 1.60.0 | Development | Apache-2.0 |
| `postcss` | 8.5.34 | Runtime | MIT |
| `rollup` | 4.69.2 | Development | MIT |
| `source-map-js` | 1.3.0 | Runtime | BSD-3-Clause |
| `tinyglobby` | 0.2.17 | Development | MIT |
| `undici-types` | 7.24.6 | Development | MIT |
| `vite/node_modules/fsevents` | 2.3.3 | Development; optional | MIT |
| `vscode-uri` | 3.2.0 | Development | MIT |

</details>

## Deployment components

The self-hosted deployment uses Node.js 24 and .NET 10 container images, PostgreSQL 17 and Caddy 2. Image references are recorded in [the Dockerfile](deploy/Dockerfile) and [Compose configuration](deploy/compose.yaml). These images are separate upstream distributions with their own license files and notices, including those for bundled operating-system packages. Their complete contents are outside the package inventories above.

## Exercise and training-plan sources

- The exercise catalog records Fitbod as its research source, with individual exercise URLs and a retrieval date in [docs/exercise-catalog.json](docs/exercise-catalog.json).
- The training-plan catalog records its provenance and source URLs in [docs/training-plans.de.json](docs/training-plans.de.json), including CrossFit benchmarks and the NHS Pilates course. Its provenance notes distinguish original OpenFit example plans from sessions following a cited source.
- Scientific references for set suggestions are linked from [SetSuggestion.vue](client/src/SetSuggestion.vue).

These references acknowledge external sources. OpenFit's MIT license does not grant rights to the referenced publishers' material or trademarks.

## Updating this inventory

When dependencies change, refresh the npm rows from `package-lock.json` and the NuGet rows from each project's restored `obj/project.assets.json` and package `.nuspec` files. Preserve upstream license and NOTICE files alongside the components to which they apply.
