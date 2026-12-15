![Network Evidence](NE.png)

# Network Evidence privacy notice

Technical configuration checked on 15 December 2026

This notice covers the [Network Evidence project](https://github.com/ZzNible/network-evidence) maintained under the GitHub account ZzNible and its three-tool plugin connection to `https://network-evidence-mcp-jrkc26rjga-ew.a.run.app/mcp`. It covers neither independent installations nor other endpoints such as the historical live beta.

## What reaches the service

The tools use offline evidence. Your client still sends requests over HTTPS to a remote service. No Network Evidence login or wallet connection is required. Please provide only public or synthetic inputs. Public transaction identifiers and IP addresses can be linked to individuals.

| Operation | Input and use |
|---|---|
| List profiles | No tool arguments. Returns declared network capabilities. |
| Read a case | A public case ID selects a historical or synthetic record. |
| Evaluate snapshots | The request identifier, timestamp, requirements, candidate identifiers, environments, network descriptions, manifests, capability snapshots and optional scope are used to calculate and verify the comparison. |

The service returns results to the requesting client. It makes no blockchain RPC calls for these tools and cannot sign or send transactions. Do not send personal data, secrets, private URLs, wallet credentials or confidential records. Keep private information out of URL paths and query strings.

## Logging and retention

The service uses Google Cloud Run in europe-west1 (Belgium) and Google Cloud Logging. The following reflects the project settings inspected on the date above. Logging helps operate the service, diagnose errors and investigate abuse.

| Data | Handling and configured retention |
|---|---|
| Tool inputs and results | Processed in application memory. The application does not intentionally save them in an application database or include request bodies or results in its routine request logs. |
| Application logs | Method, normalized route, HTTP status and elapsed time. Some errors record an error class. Startup logs include service configuration such as the accepted public origin. These logs route to the default log bucket with 30 days of retention. |
| Cloud Run request logs | Google records technical metadata. Observed fields include the caller’s network IP address, server IP address, full request URL, user agent, protocol, method, request and response sizes, status and latency. Logs also carry timestamps and service metadata. Default retention in this project is 30 days. |
| Required audit logs | Administrative activity, system events and access transparency records covered by Google's required log bucket have 400 days of retention. This applies to those audit categories, not to ordinary tool requests. |

Both inspected buckets have the Google Cloud location setting `global`. The service region alone provides no assurance that storage or processing stays in Belgium. The two retention periods describe these buckets only. They are not deadlines for deletion across all systems.

## Other providers and user choices

The calling client and its provider may process and retain conversation content, tool inputs and results under their own settings and terms. Google operates the hosting and logging infrastructure. GitHub processes visits, downloads and support requests under its own policies. Public issues are visible to others. Avoid including private details.

You can disconnect the plugin in your client. This stops further calls from that connection. To request access, correction, objection or deletion where applicable, use the [support instructions](SUPPORT.md) to request a private channel. Supply only the minimum context needed to identify an event, such as approximate UTC time, privately. The operator may be unable to link anonymous requests to a person. Requests concerning records held independently by a client or support platform should also be directed to that provider.

[Project support](https://github.com/ZzNible/network-evidence/issues) · [Terms](TERMS.md) · [Google Cloud Run logging](https://cloud.google.com/run/docs/logging)
