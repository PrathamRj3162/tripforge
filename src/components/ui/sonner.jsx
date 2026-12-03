import { Toaster as Sonner } from 'sonner'

// The app has a single light theme, so the toaster does not need a theme provider.
const Toaster = (props) => (
  <Sonner
    theme='light'
    position='bottom-center'
    className='toaster group'
    toastOptions={{
      classNames: {
        toast: 'group toast group-[.toaster]:bg-ink group-[.toaster]:text-white group-[.toaster]:border-0 group-[.toaster]:shadow-xl group-[.toaster]:rounded-xl',
        description: 'group-[.toast]:text-white/70',
        actionButton: 'group-[.toast]:bg-brand group-[.toast]:text-white',
        cancelButton: 'group-[.toast]:bg-white/10 group-[.toast]:text-white',
      },
    }}
    {...props}
  />
)

export { Toaster }
