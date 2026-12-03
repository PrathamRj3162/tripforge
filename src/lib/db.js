import { getFirestore } from 'firebase/firestore'
import { app } from './firebase'

// Imported only by the lazily loaded pages, which keeps the Firestore SDK out of the landing-page bundle.
export const db = app ? getFirestore(app) : null
