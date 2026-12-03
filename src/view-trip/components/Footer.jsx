export default function Footer() {
  return (
    <footer className='mt-8 flex flex-col items-center justify-between gap-3 border-t border-gray-100 py-8 text-sm text-gray-400 sm:flex-row'>
      <img src='/logo.svg' alt='TripForge' className='h-6 opacity-70' />
      <p className='text-center sm:text-right'>AI-generated plan. Check opening hours, prices and bookings before you travel.</p>
    </footer>
  )
}
