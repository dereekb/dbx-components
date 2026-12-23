@dereekb/twitch
=======

Twitch polls, predictions, clips and live chat. Wraps [Twurple](https://twurple.js.org/) rather than reimplementing the
Twitch API: call Twurple's `ApiClient` directly, and use this package for auth, waiting on clips, and reading chat.

- `@dereekb/twitch`: framework-free helpers. Needs Node.js.
- `@dereekb/twitch/nestjs`: `TwitchApi` and `TwitchEventSubService` injectables.
- `twitch-cli`: logs a user in and saves a token that refreshes itself.

## Log in

1. Register an application at https://dev.twitch.tv/console/apps, with `http://localhost:8976/callback` as an OAuth
   Redirect URL.
2. Set `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET`, or let the CLI prompt for them.
3. Run `twitch-cli auth login`. Add `--features chat` (or `polls`, `predictions`, `clips`, `vod-clips`) to authorize less.

The token is saved to `~/.twitch-cli/token.json`. Change that with `--token-file` or `TWITCH_TOKEN_FILE`, and gitignore the
file when it is inside a repository.

## Read chat without NestJS

```ts
import { ApiClient } from '@twurple/api';
import { twitchAuthProvider, twitchChatListener, twitchRefreshingAuth, twitchTokenFileCache } from '@dereekb/twitch';

const auth = await twitchRefreshingAuth({ clientId, clientSecret, tokenCache: twitchTokenFileCache({ filePath }) });
const apiClient = new ApiClient({ authProvider: twitchAuthProvider(auth) });
const chat = twitchChatListener({ apiClient, userId: auth.userId });

// reads the logged-in user's own channel by default
await chat.onChannelChatMessage({}, (message) => {
  if (message.messageText === '!intro') {
    playIntro();
  }
});

process.once('SIGINT', () => chat.stop());
```

Chat is untrusted input. Match it against known commands, never pass its text to a shell, and rate limit each user.

Chat arrives over an EventSub WebSocket, so it needs a long-running process, not a serverless function.

## Polls, predictions and clips

```ts
await apiClient.polls.createPoll(auth.userId, { title: 'Next game?', choices: ['Chess', 'Go'], duration: 60 });

// Twitch creates clips in the background; this waits until the clip exists
const clip = await createTwitchClipAndWait(apiClient, { clip: { channel: auth.userId } });
```

| Feature | Scope | Requires |
|---|---|---|
| Polls | `channel:manage:polls` | Partner or Affiliate |
| Predictions | `channel:manage:predictions` | Partner or Affiliate |
| Clip of the live stream | `clips:edit` | The channel is live |
| Clip from a VOD | `channel:manage:clips` or `editor:manage:clips` | |
| Read chat | `user:read:chat` | |

## NestJS

`appTwitchModuleMetadata()` reads `TWITCH_CLIENT_ID` and `TWITCH_ACCESS_TOKEN`. That token expires after about 4 hours, so an
app that keeps running provides its own `TwitchServiceConfig`:

```ts
@Module(
  appTwitchModuleMetadata({
    providers: [
      {
        provide: TwitchServiceConfig,
        useFactory: async () => ({ twitch: await twitchRefreshingAuth({ clientId, clientSecret, tokenCache }) })
      }
    ]
  })
)
export class TwitchModule {}
```

The sources for this package are in the main [@dereekb/dbx-components](https://github.com/dereekb/dbx-components) repo. Please file issues and pull requests against that repo.

License: MIT
