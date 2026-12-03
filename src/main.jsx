import React, { lazy, Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import './index.css'
import { AuthProvider } from './context/AuthContext'
import Layout from './components/custom/Layout'
import NotFound from './components/custom/NotFound'
import RequireAuth from './components/custom/RequireAuth'
import App from './App.jsx'

// The landing page ships in the main bundle; every signed-in page is its own chunk,
// so first-time visitors do not download Firestore queries and the itinerary UI up front.
const CreateTrip = lazy(() => import('./create-trip'))
const MyTrips = lazy(() => import('./my-trips'))
const ViewTrip = lazy(() => import('./view-trip/[tripId]'))
const BookTrip = lazy(() => import('./book'))
const BookingList = lazy(() => import('./bookings').then((m) => ({ default: m.BookingList })))
const BookingDetail = lazy(() => import('./bookings').then((m) => ({ default: m.BookingDetail })))

function PageFallback() {
  return (
    <div className='min-h-[60vh] flex items-center justify-center' role='status' aria-label='Loading'>
      <div className='h-8 w-8 rounded-full border-[3px] border-gray-200 border-t-ink animate-spin' />
    </div>
  )
}

const lazyPage = (Page) => (
  <Suspense fallback={<PageFallback />}>
    <Page />
  </Suspense>
)

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <App /> },
      {
        // Pages that need a login. The server and firestore.rules enforce it again; this is only the friendly layer.
        element: <RequireAuth />,
        children: [
          { path: '/create-trip', element: lazyPage(CreateTrip) },
          { path: '/view-trip/:tripId', element: lazyPage(ViewTrip) },
          { path: '/my-trips', element: lazyPage(MyTrips) },
          { path: '/book/:tripId', element: lazyPage(BookTrip) },
          { path: '/bookings', element: lazyPage(BookingList) },
          { path: '/bookings/:bookingId', element: lazyPage(BookingDetail) },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
])

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  </React.StrictMode>,
)
