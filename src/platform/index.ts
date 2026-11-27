import { isNative } from '../native/DriveSafeNative';
import * as android from './android';
import * as web from './web';

/**
 * Everything that touches the phone or the operating system goes through here.
 * The website uses ./web.ts, the Android APK uses ./android.ts. The rest of the code is shared.
 */
export const platform: typeof web = isNative() ? android : web;
