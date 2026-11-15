import type React from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, BackHandler, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import Constants from 'expo-constants'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { WebView, type WebViewNavigation, type WebViewProps } from 'react-native-webview'
import type { WebViewHttpErrorEvent } from 'react-native-webview/lib/WebViewTypes'

// react-native-webview's class typings don't line up with React 19.3's JSX types yet; the runtime is fine.
const HFWebView = WebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebView> }>

const C = { paper: '#f5f7f4', ink: '#13231f', ink2: '#4b5c56', water: '#1e6fd9', line: '#dde3df' }

/**
 * Where the HouseFax web app lives.
 * 1. EXPO_PUBLIC_HOUSEFAX_URL if set (e.g. your deployed https://housefax... URL), otherwise
 * 2. the computer running `npx expo start`, on port 8000 (where ./start.sh serves the app).
 *    The phone and the computer must be on the same Wi-Fi.
 */
function appUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_HOUSEFAX_URL
  if (fromEnv) return fromEnv.replace(/\/$/, '') + '/app'
  const host = Constants.expoConfig?.hostUri?.split(':')[0]
  return `http://${host ?? 'localhost'}:8000/app`
}

function Splash() {
  return (
    <View style={styles.center}>
      <Image source={require('./assets/icon.png')} style={styles.logo} />
      <Text style={styles.brand}>HouseFax</Text>
      <ActivityIndicator color={C.water} style={{ marginTop: 18 }} />
    </View>
  )
}

function Offline({ url, onRetry }: { url: string; onRetry: () => void }) {
  return (
    <View style={[styles.center, { paddingHorizontal: 32 }]}>
      <Image source={require('./assets/icon.png')} style={styles.logo} />
      <Text style={styles.title}>Can't reach HouseFax</Text>
      <Text style={styles.body}>
        The app couldn't load {url}. Start the server on your computer with ./start.sh, and make sure this phone is on the same Wi-Fi.
      </Text>
      <Pressable onPress={onRetry} style={({ pressed }) => [styles.button, pressed && { opacity: 0.85 }]} accessibilityRole="button">
        <Text style={styles.buttonText}>Try again</Text>
      </Pressable>
    </View>
  )
}

function Main() {
  const url = useRef(appUrl()).current
  const web = useRef<WebView>(null)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const [canGoBack, setCanGoBack] = useState(false)
  const [key, setKey] = useState(0)

  // Android hardware back button steps back inside the web app first.
  useEffect(() => {
    if (Platform.OS !== 'android') return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack) { web.current?.goBack(); return true }
      return false
    })
    return () => sub.remove()
  }, [canGoBack])

  const retry = useCallback(() => { setFailed(false); setLoaded(false); setKey((k) => k + 1) }, [])
  const onNav = useCallback((n: WebViewNavigation) => setCanGoBack(n.canGoBack), [])

  if (failed) return <Offline url={url} onRetry={retry} />

  return (
    <View style={{ flex: 1 }}>
      <HFWebView
        key={key}
        ref={web}
        source={{ uri: url }}
        applicationNameForUserAgent="HouseFaxApp/1.0"
        geolocationEnabled
        javaScriptEnabled
        domStorageEnabled
        allowsBackForwardNavigationGestures
        pullToRefreshEnabled
        setSupportMultipleWindows={false}
        onNavigationStateChange={onNav}
        onLoadEnd={() => setLoaded(true)}
        onError={() => setFailed(true)}
        onHttpError={(e: WebViewHttpErrorEvent) => { if (e.nativeEvent.statusCode >= 500) setFailed(true) }}
        onContentProcessDidTerminate={() => web.current?.reload()}
        onRenderProcessGone={() => web.current?.reload()}
        style={{ flex: 1, backgroundColor: C.paper }}
      />
      {!loaded && <View style={StyleSheet.absoluteFill}><Splash /></View>}
    </View>
  )
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={{ flex: 1, backgroundColor: C.paper }} edges={['top', 'left', 'right']}>
        <Main />
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper },
  logo: { width: 72, height: 72, borderRadius: 18 },
  brand: { marginTop: 14, fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  title: { marginTop: 18, fontSize: 22, fontWeight: '800', color: C.ink, textAlign: 'center' },
  body: { marginTop: 10, fontSize: 15, lineHeight: 22, color: C.ink2, textAlign: 'center' },
  button: { marginTop: 22, backgroundColor: C.ink, paddingHorizontal: 22, paddingVertical: 13, borderRadius: 12 },
  buttonText: { color: C.paper, fontSize: 16, fontWeight: '700' },
})
