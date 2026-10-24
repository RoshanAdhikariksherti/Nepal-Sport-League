import { Redirect } from 'expo-router';

// Recovery always goes through /auth/callback, which exchanges the recovery
// token and sends the user to /setnewpasswordscreen. This route exists only so
// legacy recovery links pointing at /reset-password still land in the flow,
// and it has no usable implementation of its own (the password form requires
// the session created by the /auth/callback code exchange).
export default function ResetPasswordScreen() {
  return <Redirect href="/setnewpasswordscreen" />;
}
