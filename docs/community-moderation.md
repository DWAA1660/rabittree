# Community safety and moderation

Signed-in users can use **Safety** on a Community post or conversation and
**Community safety** to manage their own mute and block settings. These settings
follow the account across devices. Mute hides that rabbitry’s Community posts,
comments and message alerts, but still allows messages. Block stops new Community
messages, follows, likes and comments across the two accounts while preserving
their prior messages. Public profiles and anonymous public contact are not hidden
by the signed-in Community block.

Reports go into the deployment’s SQLite database, not to the other participant.
Only the configured moderator accounts can read or mark reports reviewed. A
conversation report does not copy the private thread; moderators see only the
optional details the reporter chose to submit. The report subject is shown to
moderators without the reporter’s account ID. Reviewing a report does not
automatically impose sanctions or notify the participants.

To set up the queue, put the **existing RabbitTree user IDs** of the trusted
moderators in the API server’s `COMMUNITY_MODERATOR_USER_IDS` environment variable,
separated by commas, then restart the API. These are the `user.id` values returned
to the signed-in moderator by `/api/v1/auth/me`, not email addresses or display
names. Do not put this variable in the web client’s environment. When unset,
the server denies queue access to all accounts. The moderators can open the
review queue from **Community safety**.
