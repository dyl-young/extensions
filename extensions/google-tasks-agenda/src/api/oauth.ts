import { getPreferenceValues } from "@raycast/api";
import { OAuthService, withAccessToken } from "@raycast/utils";

/**
 * Authentication, using the same OAuthService flow as the Google Calendar
 * extension — token exchange and refresh are handled by Raycast rather than by
 * hand.
 *
 * The one thing that cannot be shared is the client. OAuthService.google requires
 * a clientId (unlike, say, its github provider, where Raycast supplies a default),
 * and the IDs the calendar extension uses belong to Raycast's own Google Cloud
 * project, which is set up for calendar and contacts — not tasks. So this asks for
 * a client ID of your own:
 *
 *   https://console.developers.google.com/apis/credentials
 *   application type "iOS" (required for PKCE), bundle ID com.raycast,
 *   with the Google Tasks API enabled on the project.
 */
const google = OAuthService.google({
  clientId: getPreferenceValues<ExtensionPreferences>().clientId,
  scope: "https://www.googleapis.com/auth/tasks",
});

/** Wraps a command so it has an access token before it renders. */
export function withGoogleTasks<Input, Output>(
  ComponentOrFn: ((props: Input) => Promise<Output>) | React.ComponentType<Input>,
) {
  return withAccessToken<Input>(google)(ComponentOrFn);
}
