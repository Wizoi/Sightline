# App Store Deployment Readiness Checklist

## Overview
This document tracks the readiness of Sightline for deployment to app stores (iOS App Store, Android Play Store, or as a PWA).

## Completed Tasks

### ✅ PWA Infrastructure
- [x] PWA manifest created (`public/manifest.json`)
- [x] Service worker implemented (`public/sw.js`) with offline support
- [x] Service worker registered in `index.html`
- [x] Viewport meta tag configured for mobile
- [x] Theme colors and apple-mobile-web-app settings added
- [x] Apple touch icons added

### ✅ Icon Generation
- [x] SVG placeholder icons created in `public/icons/`
- [x] Icon generation script created (`scripts/generate-icons.mjs`)
- [x] All required icon sizes generated (72x72 to 512x512)
- [x] Icons added to PWA manifest
- [x] Build script updated to regenerate icons after build

### ✅ Mobile Support Verification
- [x] Touch event detection implemented
- [x] Orientation handling for portrait/landscape
- [x] Camera switching functionality
- [x] File upload support for piece storage
- [x] Responsive viewport configuration

### ✅ Storage Management
- [x] IndexedDB usage in `pieceStore.js`
- [x] Storage quota awareness needed (see below)

### ✅ Audio Support
- [x] Audio context initialization
- [x] Background audio considerations (see below)

### ✅ Camera/Permission Support
- [x] Camera initialization with `playsinline` attribute
- [x] Permission handling for camera access

## Remaining Tasks

### 🔴 High Priority
1. **IndexedDB Storage Management**
   - Implement storage quota checking in `pieceStore.js`
   - Add automatic cleanup strategy for old pieces
   - Add migration support for schema changes

2. **Storage Quota Handling**
   - Implement `navigator.storage.estimate()` checking
   - Add quota exceeded warnings
   - Implement automatic cleanup when approaching quota

3. **Background Audio (iOS 13+)**
   - Add `AVAudioSession` configuration for iOS
   - Implement background audio mode for iOS App Store
   - Add audio session restoration on app resume

4. **Camera Permission Handling**
   - Add explicit camera permission request UI
   - Handle permission denied gracefully
   - Add "Use Camera" toggle in settings

### 🟡 Medium Priority
5. **Performance Optimization**
   - Profile frame rates on mobile devices
   - Optimize video processing for lower-end devices
   - Implement lazy loading for pieces

6. **Analytics Integration**
   - Add analytics for app store submission
   - Track crash reports
   - Monitor performance metrics

7. **Error Reporting**
   - Integrate Sentry or similar error tracking
   - Add user-friendly error messages
   - Implement retry logic for failed operations

### 🟢 Low Priority
8. **Localization**
   - Add i18n support for multiple languages
   - Localize app store descriptions

9. **Testing**
   - Test on various iOS and Android devices
   - Test on different network conditions (offline, weak connection)
   - Test with different camera qualities

10. **App Store Metadata**
    - Write app descriptions for iOS and Android
    - Create screenshots for app stores
    - Prepare keywords for app store SEO

## Technical Debt

### IndexedDB Storage Management
The `pieceStore.js` file uses IndexedDB but needs:
- Storage quota checking
- Automatic cleanup of old pieces
- Migration support for schema changes

### Service Worker Caching
- Current implementation caches main assets
- Consider caching API responses if using a backend
- Consider stale-while-revalidate strategy for dynamic content

## App Store Requirements

### iOS App Store
- [ ] PWA manifest not applicable (need native app)
- [ ] Need to convert to native iOS app (React Native, Capacitor, or native)
- [ ] Need to handle iOS-specific audio APIs
- [ ] Need to handle iOS camera permissions
- [ ] Need to create App Store screenshots
- [ ] Need to write App Store description and keywords

### Android Play Store
- [ ] PWA can be uploaded as Android app via WebView
- [ ] Or convert to native Android app
- [ ] Need to handle Android camera permissions in manifest
- [ ] Need to handle Android storage permissions
- [ ] Need to create Play Store screenshots
- [ ] Need to write Play Store description and keywords

### PWA Deployment (Alternative)
- [ ] Already have all PWA infrastructure
- [ ] Need to test PWA installation on iOS (Safari) and Android
- [ ] Need to verify offline functionality
- [ ] Need to test on various devices

## Next Steps

1. **Immediate**
   - Implement IndexedDB storage management in `pieceStore.js`
   - Add storage quota checking and cleanup
   - Add background audio support for iOS

2. **Short-term**
   - Add camera permission handling
   - Test on various mobile devices
   - Optimize performance on lower-end devices

3. **Long-term**
   - Decide on native vs PWA deployment
   - Create app store assets (screenshots, descriptions)
   - Submit to app stores

## Notes

- Current implementation is PWA-ready
- For App Store deployment, consider using Capacitor or similar wrapper
- PWA is a valid deployment option for both iOS and Android
- Consider the pros/cons of native vs PWA for your target audience
