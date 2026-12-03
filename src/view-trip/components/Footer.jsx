export default function Footer() {
  return (
    <footer className='mt-8 flex items-center justify-between gap-3 border-t border-gray-100 py-8 text-sm text-gray-400'>
      <img src='/logo.svg' alt='TripForge' className='h-6 opacity-70' />
      <p>© {new Date().getFullYear()} TripForge</p>
    </footer>
  )
}
