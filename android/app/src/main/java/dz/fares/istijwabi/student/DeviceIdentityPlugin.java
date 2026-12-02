package dz.fares.istijwabi.student;

import android.annotation.SuppressLint;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DeviceIdentity")
public class DeviceIdentityPlugin extends Plugin {
    @SuppressLint("HardwareIds")
    @PluginMethod
    public void getDeviceIdentity(PluginCall call) {
        String androidId = "";
        try {
            String raw = Settings.Secure.getString(
                getContext().getContentResolver(),
                Settings.Secure.ANDROID_ID
            );
            if (raw != null) {
                androidId = raw.trim();
            }
        } catch (Exception ignored) {
        }

        JSObject ret = new JSObject();
        ret.put("androidId", androidId);
        ret.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "");
        ret.put("model", Build.MODEL != null ? Build.MODEL : "");
        ret.put("brand", Build.BRAND != null ? Build.BRAND : "");
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        call.resolve(ret);
    }
}
