import React from 'react'
import ReactDOM from 'react-dom/client'
import { APIProvider } from '@vis.gl/react-google-maps'
import App from './App'
import Landing from './Landing'
import '@fontsource-variable/schibsted-grotesk'
import './index.css'

const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined
// The native mobile app opens straight into the map.
const inApp = window.location.pathname.startsWith('/app') || navigator.userAgent.includes('HouseFaxApp')
const Page = inApp ? App : Landing

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {key ? (
      <APIProvider apiKey={key} libraries={['places', 'geocoding', 'marker']} region="IE">
        <Page />
      </APIProvider>
    ) : (
      <Page />
    )}
  </React.StrictMode>,
)
