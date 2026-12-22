const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withDangerousMod, withMainApplication } = require('expo/config-plugins');

/**
 * Injects GhostRun's native Android phone-to-phone BLE Advertiser/Scanner module
 * and optional BLE feature declaration during Expo prebuild.
 */
function withBleMesh(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;

    // Ensure legacy Bluetooth permissions remain scoped to Android 11 (API <= 30)
    const perms = manifest['uses-permission'] || [];
    for (const entry of perms) {
      const name = entry?.$?.['android:name'];
      if (name === 'android.permission.BLUETOOTH' || name === 'android.permission.BLUETOOTH_ADMIN') {
        entry.$['android:maxSdkVersion'] = '30';
      }
    }

    // Mark BLE hardware optional so devices without BLE can still install from stores
    const features = manifest['uses-feature'] || [];
    const hasBleFeature = features.some(
      (f) => f?.$?.['android:name'] === 'android.hardware.bluetooth_le',
    );
    if (!hasBleFeature) {
      features.push({
        $: {
          'android:name': 'android.hardware.bluetooth_le',
          'android:required': 'false',
        },
      });
    }
    manifest['uses-feature'] = features;

    return cfg;
  });

  config = withMainApplication(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('com.ghostrun.app.ble.BleMeshPackage')) {
      contents = contents.replace(
        'import expo.modules.ExpoReactHostFactory',
        'import expo.modules.ExpoReactHostFactory\nimport com.ghostrun.app.ble.BleMeshPackage',
      );
    }
    if (!contents.includes('add(BleMeshPackage())')) {
      contents = contents.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {\n          add(BleMeshPackage())',
      );
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const projectRoot = cfg.modRequest.projectRoot;
      const srcDir = path.join(projectRoot, 'plugins', 'native-ble');
      const dstDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        'com',
        'ghostrun',
        'app',
        'ble',
      );
      fs.mkdirSync(dstDir, { recursive: true });
      for (const fileName of ['BleMeshModule.kt', 'BleMeshPackage.kt']) {
        const src = path.join(srcDir, fileName);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(dstDir, fileName));
        }
      }
      return cfg;
    },
  ]);

  return config;
}

module.exports = withBleMesh;
