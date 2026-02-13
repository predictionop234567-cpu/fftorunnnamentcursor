/**
 * ArenaRoyale X - Authentication Module
 * Mobile number converts to email format: 9876543210@gmail.com
 * NO client-side wallet manipulation - all financial ops via Cloud Functions
 */

const AuthModule = (function() {
  const DOMAIN = '@arenaroyalex.app'; // Internal email format (PRD: like 9876543210@gmail.com)

  /**
   * Convert 10-digit mobile to internal email format
   * @param {string} mobile - 10 digit mobile number
   * @returns {string} email format for Firebase Auth
   */
  function mobileToEmail(mobile) {
    const cleaned = String(mobile).replace(/\D/g, '');
    if (cleaned.length !== 10) return null;
    return `${cleaned}${DOMAIN}`;
  }

  /**
   * Validate mobile format (exactly 10 digits)
   */
  function validateMobile(mobile) {
    const cleaned = String(mobile).replace(/\D/g, '');
    return cleaned.length === 10 && /^\d{10}$/.test(cleaned);
  }

  /**
   * Validate password (min 6 chars)
   */
  function validatePassword(password) {
    return password && password.length >= 6;
  }

  /**
   * Register user with mobile + password
   * Creates Firebase Auth + Realtime DB user record
   */
  async function register(mobile, password) {
    if (!validateMobile(mobile)) {
      throw new Error('Please enter a valid 10-digit mobile number');
    }
    if (!validatePassword(password)) {
      throw new Error('Password must be at least 6 characters');
    }

    const email = mobileToEmail(mobile);
    if (!email) throw new Error('Invalid mobile format');

    const userCred = await auth.createUserWithEmailAndPassword(email, password);
    // User record + wallet init created by Cloud Function onAuthCreate
    return userCred;
  }

  /**
   * Login with mobile + password
   * Checks banned status before allowing access
   */
  async function login(mobile, password) {
    if (!validateMobile(mobile)) {
      throw new Error('Please enter a valid 10-digit mobile number');
    }
    if (!password) {
      throw new Error('Password is required');
    }

    const email = mobileToEmail(mobile);
    const userCred = await auth.signInWithEmailAndPassword(email, password);
    const uid = userCred.user.uid;

    const userSnap = await db.ref(`users/${uid}`).once('value');
    const userData = userSnap.val();
    if (!userData) throw new Error('User record not found');

    if (userData.banned) {
      await auth.signOut();
      throw new Error('Your account has been banned. Contact support.');
    }

    return userCred;
  }

  /**
   * Sign out
   */
  function logout() {
    return auth.signOut();
  }

  /**
   * Get current user data (including wallet)
   */
  async function getCurrentUser() {
    const user = auth.currentUser;
    if (!user) return null;

    const snap = await db.ref(`users/${user.uid}`).once('value');
    return { uid: user.uid, ...snap.val() };
  }

  /**
   * Get current user ID
   */
  function getCurrentUserId() {
    return auth.currentUser ? auth.currentUser.uid : null;
  }

  return {
    mobileToEmail,
    validateMobile,
    validatePassword,
    register,
    login,
    logout,
    getCurrentUser,
    getCurrentUserId,
    auth,
    db
  };
})();
