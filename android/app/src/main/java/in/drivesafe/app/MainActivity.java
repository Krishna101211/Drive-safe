package in.drivesafe.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // our own plugin lives in this app (not in node_modules), so register it before the bridge starts
        registerPlugin(DriveSafeNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
