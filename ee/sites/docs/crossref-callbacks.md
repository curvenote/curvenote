# Crossref notification callbacks

Crossref can call SCMS when a deposit has a result, so the DOI page updates within about a minute
instead of at the next scheduled poll. Polling keeps running either way: callbacks only bring the
next poll forward, so a role without callbacks still registers DOIs.

## How it works

- Crossref calls `https://<scms host>/crossref/callback` with the deposit's `doi_batch_id` in the
  `CROSSREF-EXTERNAL-ID` header. Callbacks are not signed, so the route trusts nothing else in the
  request and never fetches `CROSSREF-RETRIEVE-URL`.
- A queued deposit's scheduled poll is moved to now, and the per-minute sweep runs it.
- A 200 stops Crossref retrying; any other answer except 500 is retried every 7 to 10 minutes for
  seven days. The route never answers 500, because Crossref drops a callback that gets one.

| Scenario                                                                                                                              | Route answers | What happens next                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| No `CROSSREF-EXTERNAL-ID` header, e.g. the reachability check below                                                                   | 200           | Nothing; logged as `missing_id`                                                                                               |
| An id no deposit carries: a registration test, or a deposit from another deployment on the same role                                  | 200           | Nothing; logged as `unknown_id`                                                                                               |
| Deposit already SUCCEEDED or FAILED, including one failed after the 72-hour polling horizon or because its deposit or poll job failed | 200           | Nothing; logged as `settled`                                                                                                  |
| Deposit QUEUED with its next poll scheduled                                                                                           | 200           | The next per-minute sweep runs the poll, which reads the result                                                               |
| Deposit QUEUED while its poll is running or already picked up by the sweep                                                            | 503           | Crossref retries; by then the poll has settled the deposit or scheduled the next one                                          |
| Deposit PENDING: Crossref answered before the deposit job recorded the deposit                                                        | 503           | Crossref retries; the first poll runs a minute after the deposit job anyway                                                   |
| Deposit QUEUED after its poll job failed, and the `DOI_DEPOSIT_FAIL` job that should have failed the attempt also failed              | 503           | Crossref retries for seven days and the deposit stays QUEUED; the failed `DOI_DEPOSIT_FAIL` job shows in the system jobs page |
| Database unavailable                                                                                                                  | 503           | Crossref retries                                                                                                              |

## Registering a role

Callbacks are activated per role. Do this once for Curvenote's role (`curv`) on each Crossref host,
and once for each CUSTOM_PREFIX site's role.

1. Check that Crossref can reach the route without signing in. This should answer 200; a Vercel
   login page or a 401 means Deployment Protection is in the way. The SCMS logs show
   `[crossref-callback] null missing_id`:

   ```bash
   curl -i -X POST https://<scms host>/crossref/callback
   ```

2. Export the credentials from the deployment's `app.extensions.sites.crossref` config, the role,
   and an endpoint name after the deployment. Read the password without echoing it, so it stays out
   of the shell history:

   ```bash
   export CROSSREF_HOST=https://test.crossref.org CROSSREF_USER=doi@curvenote.com/curv
   export CROSSREF_ENDPOINT=com.curvenote.scms.staging
   read -rs CROSSREF_PASSWORD && export CROSSREF_PASSWORD
   ```

3. Point the endpoint at the route with Crossref's `setNotifyEndpoint`. Crossref only accepts
   these calls as GET, so the password travels in the query string:

   ```bash
   curl -s -D - -G "$CROSSREF_HOST/notification-callback/exec/setNotifyEndpoint" \
     --data-urlencode "usr=$CROSSREF_USER" --data-urlencode "pwd=$CROSSREF_PASSWORD" \
     --data-urlencode "endpoint=$CROSSREF_ENDPOINT" \
     --data-urlencode "url=https://<scms host>/crossref/callback"
   ```

4. Ask Crossref to call the endpoint once with `createNotificationCallback`:

   ```bash
   curl -s -D - -G "$CROSSREF_HOST/notification-callback/exec/createNotificationCallback" \
     --data-urlencode "usr=$CROSSREF_USER" --data-urlencode "pwd=$CROSSREF_PASSWORD" \
     --data-urlencode "notifyEndpoint=$CROSSREF_ENDPOINT" \
     --data-urlencode "notifyPayloadContentType=text/plain" \
     --data-urlencode "notifyPayloadContent=Curvenote callback test" \
     --data-urlencode "externalTrackingId=test-$(date +%s)"
   ```

   A 200 from Crossref proves nothing: the test host answers 200 even to wrong credentials. The
   proof is `[crossref-callback] "test-<n>" unknown_id` in the SCMS logs a few minutes later.

5. Email support@crossref.org asking to activate callbacks for metadata deposit results, with the
   endpoint name, the username (`doi@curvenote.com/<role>`) and the prefix. Activation takes 7 to
   10 business days.
