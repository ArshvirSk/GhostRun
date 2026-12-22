package com.ghostrun.app.ble

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.BluetoothLeAdvertiser
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Base64
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * Native phone-to-phone BLE proximity advertiser & scanner for GhostRun.
 * Broadcasts and filters a compact 12-byte Manufacturer Specific Data payload
 * under GhostRun manufacturer ID 0x6752 ("GR").
 */
class BleMeshModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  companion object {
    const val NAME = "GhostRunBleMesh"
    const val MANUFACTURER_ID = 0x6752
    const val EVENT_PACKET = "GhostRunBlePacket"
  }

  private var scanner: BluetoothLeScanner? = null
  private var advertiser: BluetoothLeAdvertiser? = null
  private var scanCallback: ScanCallback? = null
  private var advertiseCallback: AdvertiseCallback? = null
  private var isScanning = false
  private var isAdvertising = false

  override fun getName(): String = NAME

  @ReactMethod
  fun addListener(eventName: String) {
    // Required for React Native NativeEventEmitter compatibility
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    // Required for React Native NativeEventEmitter compatibility
  }

  private fun getBluetoothAdapter(): BluetoothAdapter? {
    val manager = reactContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
    return manager?.adapter
  }

  private fun hasRequiredPermissions(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      hasPermission(Manifest.permission.BLUETOOTH_SCAN) &&
        hasPermission(Manifest.permission.BLUETOOTH_ADVERTISE) &&
        hasPermission(Manifest.permission.BLUETOOTH_CONNECT)
    } else {
      hasPermission(Manifest.permission.ACCESS_FINE_LOCATION) &&
        hasPermission(Manifest.permission.BLUETOOTH)
    }
  }

  private fun hasPermission(perm: String): Boolean {
    return ContextCompat.checkSelfPermission(reactContext, perm) ==
      PackageManager.PERMISSION_GRANTED
  }

  @ReactMethod
  fun getCapabilities(promise: Promise) {
    try {
      val hasBleFeature =
        reactContext.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)
      val adapter = getBluetoothAdapter()
      val enabled = adapter?.isEnabled == true
      val permitted = hasRequiredPermissions()
      val map =
        Arguments.createMap().apply {
          putBoolean("hasBle", hasBleFeature)
          putBoolean("isEnabled", enabled)
          putBoolean("hasPermissions", permitted)
          putBoolean("isScanning", isScanning)
          putBoolean("isAdvertising", isAdvertising)
        }
      promise.resolve(map)
    } catch (e: Exception) {
      promise.reject("BLE_CAPABILITIES_ERR", e.message, e)
    }
  }

  @SuppressLint("MissingPermission")
  @ReactMethod
  fun startMesh(frameBase64: String, promise: Promise) {
    val adapter = getBluetoothAdapter()
    if (adapter == null || !adapter.isEnabled) {
      val res =
        Arguments.createMap().apply {
          putBoolean("scanning", false)
          putBoolean("advertising", false)
          putString("reason", "bluetooth_disabled")
        }
      promise.resolve(res)
      return
    }
    if (!hasRequiredPermissions()) {
      val res =
        Arguments.createMap().apply {
          putBoolean("scanning", false)
          putBoolean("advertising", false)
          putString("reason", "missing_permissions")
        }
      promise.resolve(res)
      return
    }

    val payload =
      try {
        Base64.decode(frameBase64, Base64.DEFAULT)
      } catch (e: Exception) {
        promise.reject("BLE_INVALID_FRAME", "Invalid base64 frame", e)
        return
      }

    stopInternal()

    var scanStarted = false
    var advStarted = false

    try {
      val leScanner = adapter.bluetoothLeScanner
      if (leScanner != null) {
        val filter =
          ScanFilter.Builder().setManufacturerData(MANUFACTURER_ID, ByteArray(0)).build()
        val settings =
          ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_BALANCED)
            .setReportDelay(0L)
            .build()
        val cb =
          object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult?) {
              handleScanResult(result)
            }

            override fun onBatchScanResults(results: MutableList<ScanResult>?) {
              results?.forEach { handleScanResult(it) }
            }

            override fun onScanFailed(errorCode: Int) {
              isScanning = false
            }
          }
        leScanner.startScan(listOf(filter), settings, cb)
        scanner = leScanner
        scanCallback = cb
        isScanning = true
        scanStarted = true
      }
    } catch (_: SecurityException) {
      isScanning = false
    } catch (_: Exception) {
      isScanning = false
    }

    advStarted = startAdvertisingBytes(adapter, payload)

    val out =
      Arguments.createMap().apply {
        putBoolean("scanning", scanStarted)
        putBoolean("advertising", advStarted)
        putString("reason", if (scanStarted) "ok" else "scan_unavailable")
      }
    promise.resolve(out)
  }

  @SuppressLint("MissingPermission")
  @ReactMethod
  fun updateFrame(frameBase64: String, promise: Promise) {
    val adapter = getBluetoothAdapter()
    if (adapter == null || !adapter.isEnabled || !hasRequiredPermissions()) {
      promise.resolve(false)
      return
    }
    val payload =
      try {
        Base64.decode(frameBase64, Base64.DEFAULT)
      } catch (_: Exception) {
        promise.resolve(false)
        return
      }
    stopAdvertisingOnly()
    val started = startAdvertisingBytes(adapter, payload)
    promise.resolve(started)
  }

  @SuppressLint("MissingPermission")
  @ReactMethod
  fun stopMesh(promise: Promise) {
    stopInternal()
    promise.resolve(true)
  }

  @SuppressLint("MissingPermission")
  private fun startAdvertisingBytes(adapter: BluetoothAdapter, payload: ByteArray): Boolean {
    return try {
      val leAdv = adapter.bluetoothLeAdvertiser ?: return false
      val advSettings =
        AdvertiseSettings.Builder()
          .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_BALANCED)
          .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
          .setConnectable(false)
          .setTimeout(0)
          .build()
      val advData =
        AdvertiseData.Builder()
          .setIncludeDeviceName(false)
          .setIncludeTxPowerLevel(false)
          .addManufacturerData(MANUFACTURER_ID, payload)
          .build()
      val cb =
        object : AdvertiseCallback() {
          override fun onStartSuccess(settingsInEffect: AdvertiseSettings?) {
            isAdvertising = true
          }

          override fun onStartFailure(errorCode: Int) {
            isAdvertising = false
          }
        }
      leAdv.startAdvertising(advSettings, advData, cb)
      advertiser = leAdv
      advertiseCallback = cb
      isAdvertising = true
      true
    } catch (_: SecurityException) {
      isAdvertising = false
      false
    } catch (_: Exception) {
      isAdvertising = false
      false
    }
  }

  private fun handleScanResult(result: ScanResult?) {
    val record = result?.scanRecord ?: return
    val mfgBytes = record.getManufacturerSpecificData(MANUFACTURER_ID) ?: return
    if (mfgBytes.size < 12) return

    val frameBase64 = Base64.encodeToString(mfgBytes, Base64.NO_WRAP)
    val payload =
      Arguments.createMap().apply {
        putString("frameBase64", frameBase64)
        putInt("rssi", result.rssi)
        putDouble("timestampMs", System.currentTimeMillis().toDouble())
      }
    try {
      reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(EVENT_PACKET, payload)
    } catch (_: Exception) {
      // Host catalyst instance may be tearing down
    }
  }

  @SuppressLint("MissingPermission")
  private fun stopAdvertisingOnly() {
    try {
      val cb = advertiseCallback
      if (cb != null) advertiser?.stopAdvertising(cb)
    } catch (_: Exception) {
      // Ignore stop failures when Bluetooth toggled off
    }
    advertiseCallback = null
    isAdvertising = false
  }

  @SuppressLint("MissingPermission")
  private fun stopInternal() {
    try {
      val cb = scanCallback
      if (cb != null) scanner?.stopScan(cb)
    } catch (_: Exception) {
      // Ignore stop failures
    }
    scanCallback = null
    scanner = null
    isScanning = false
    stopAdvertisingOnly()
    advertiser = null
  }

  override fun invalidate() {
    stopInternal()
    super.invalidate()
  }
}
