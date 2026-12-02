/**
 * This build's version, compared with the server's minimum (config/public `app.minVersion`) and
 * reported with the device registration. Keep package.json's version in step with the native
 * versionName (android/app/build.gradle) and MARKETING_VERSION (iOS) when releasing.
 */
export const APP_VERSION: string = require('../../package.json').version
