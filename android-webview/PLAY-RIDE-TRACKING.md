# YLP TAXI rider tracking: Play Store release checklist

Version 12.2.0 (versionCode 1213) adds background GPS for YLP TAXI riders. It uses a **location foreground
service** (`RideTrackingService`) that runs only while a rider has an active ride, with a notification
showing the whole time. Customers never see it or get asked for it.

## 1. Before building

1. YLP TAXI must be on a **permanent https address** (for example `https://taxi.momsmagic.shop`).
   A trycloudflare.com link changes on every restart, so it must never go into a Play build.
2. Put the address in `android-webview/gradle.properties`:
   ```
   taxiUrl=https://taxi.momsmagic.shop
   ```
   Leave it out and the taxi features are switched off. The food app still works as before.
3. Build with Android Studio's JDK:
   ```
   export JAVA_HOME="/c/Program Files/Android/Android Studio/jbr"
   ./gradlew :app:bundleRelease
   ```
   Upload `app/build/outputs/bundle/release/app-release.aab`.

## 2. Play Console: Foreground service declaration

Go to **App content → Foreground service permissions** and declare:

- **Permission:** `FOREGROUND_SERVICE_LOCATION`
- **Task type:** Navigation / location tracking started by the user
- **Description** (paste):
  > Riders who deliver YLP TAXI scooter rides use this. When a rider accepts a ride, the app tracks
  > the rider's location until the ride ends, including when the screen is off or another app is open.
  > This measures the km travelled, which sets the fare, and shows the customer where the rider is.
  > A notification shows while tracking is on, and it stops when the ride is completed or cancelled.
- **Video:** a 30–60 second screen recording on a phone:
  1. Rider logs in at the YLP TAXI rider screen and accepts a ride.
  2. The "Ride tracking" explanation appears; tap Continue, then allow location.
  3. The "YLP TAXI ride in progress" notification appears.
  4. Lock the screen or open another app, then come back and show the km going up.
  5. Complete the ride, and the notification disappears.
  Upload it to YouTube as **Unlisted** and paste the link.

This app does **not** ask for "Allow all the time" (`ACCESS_BACKGROUND_LOCATION`). The tracker is started
while the app is on screen, which Android allows with the normal "While using the app" permission, so
the stricter background-location review is not needed.

## 3. Play Console: Data safety

Update **App content → Data safety**:

- **Location → Precise location:** Collected. Purpose: **App functionality**.
  Not shared with third parties. Processed while the app is in use and, for riders, during an active ride
  in the background.
- Keep the existing answers for the food app.

## 4. Privacy policy

Add a paragraph to the privacy policy on momsmagic.shop:

> **YLP TAXI riders.** While a rider has an active ride, the app collects the rider's precise location,
> including in the background, to measure the distance travelled for the fare and to show the customer
> where the rider is. Location collection stops when the ride ends. Ride locations are stored with the
> ride record and are not sold or shared for advertising.

## 5. How it behaves

- **Starting:** the rider page asks the app to start when a ride becomes active. The first time, a
  disclosure dialog explains the tracking before Android's permission prompt.
- **Stopping:** when the ride ends, the rider logs out, or the server reports three times in a row that
  there is no active ride.
- **Readings:** high-accuracy GPS about every 3 seconds. Fake-GPS (mock) readings are dropped.
- **No network:** readings wait in a queue and are sent in order when the network returns. Each reading
  carries its age, so the server times it correctly even if the phone's clock is wrong.
- **Battery savers:** the first time, riders are offered the app's settings to set Battery to
  "Unrestricted". Xiaomi, Vivo, Oppo and Realme phones in particular stop background apps without it.
