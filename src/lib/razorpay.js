// Loads Razorpay Checkout once, on demand (only when someone reaches the payment step).
let loading

export function loadRazorpay() {
  if (typeof window !== 'undefined' && window.Razorpay) return Promise.resolve(window.Razorpay)
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://checkout.razorpay.com/v1/checkout.js'
      script.async = true
      script.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error('Razorpay did not load')))
      script.onerror = () => { loading = null; reject(new Error('Couldn’t load the payment window. Check your connection.')) }
      document.head.appendChild(script)
    })
  }
  return loading
}

// Opens Checkout and resolves with Razorpay's success response, or rejects with a readable error.
export async function payWithRazorpay(order) {
  const Razorpay = await loadRazorpay()
  return new Promise((resolve, reject) => {
    const rzp = new Razorpay({
      key: order.keyId,
      amount: order.amount,
      currency: order.currency,
      order_id: order.orderId,
      name: 'TripForge',
      description: order.description,
      prefill: order.prefill,
      notes: order.notes,
      theme: { color: '#f56551' },
      handler: (response) => resolve(response),
      modal: { ondismiss: () => reject(Object.assign(new Error('Payment cancelled.'), { code: 'payment_cancelled' })) },
    })
    rzp.on('payment.failed', (r) => reject(Object.assign(new Error(r?.error?.description || 'The payment failed. No money was taken.'), { code: 'payment_failed' })))
    rzp.open()
  })
}
