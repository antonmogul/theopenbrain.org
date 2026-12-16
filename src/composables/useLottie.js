import { publicAsset } from "../helper/publicAsset.mjs";
// Single point of dynamic import for lottie-web. Components await loadLottie()
// inside onMounted before calling lottie.loadAnimation(...) so the async import
// can't race with the mount lifecycle.
//
// Prior pattern was `let lottie; import("lottie-web").then(m => lottie = m.default)`
// in each component, then calling lottie.loadAnimation in onMounted without
// awaiting. That threw "Cannot read properties of undefined" intermittently
// whenever mount happened before the import resolved.

let lottiePromise = null;

export function loadLottie() {
  if (!lottiePromise) {
    lottiePromise = import("lottie-web").then((m) =>
      versionedLottie(m.default)
    );
  }
  return lottiePromise;
}

// A path load reads its JSON asynchronously. config_ready fires before
// lottie-web preloads its images. Data loads already have their assets.
export function versionedLottie(player) {
  return {
    loadAnimation(options) {
      const { path, animationData } = options;
      if (animationData) versionImages(animationData, "");
      const animation = player.loadAnimation(
        path ? { ...options, path: publicAsset(path) } : options
      );
      if (path?.startsWith("/publicAssets/")) {
        const folder = path.slice(0, path.lastIndexOf("/") + 1);
        animation.addEventListener("config_ready", () =>
          versionImages(animation.animationData, folder)
        );
      }
      return animation;
    },
  };
}

function versionImages(data, folder) {
  for (const asset of data.assets || []) {
    if (!asset.p || asset.p.startsWith("data:")) continue;
    const src = asset.e ? asset.p : folder + (asset.u || "") + asset.p;
    const versioned = publicAsset(src);
    if (versioned !== src) {
      asset.p = versioned;
      asset.u = "";
      asset.e = 1;
    }
  }
}
