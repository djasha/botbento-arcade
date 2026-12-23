// Only short-lived, client-facing credentials leave the Worker.
export async function fpsIce(env,fetchImpl=fetch) {
  const iceServers=[{urls:"stun:stun.cloudflare.com:3478"}];
  const {CF_TURN_TOKEN_ID:id,CF_TURN_API_TOKEN:secret}=env;
  if (id && secret) {
    try {
      const url="https://rtc.live.cloudflare.com/v1/turn/keys/"+encodeURIComponent(id)+"/credentials/generate-ice-servers";
      const res=await fetchImpl(url,{method:"POST",redirect:"error",signal:AbortSignal.timeout(3000),
        headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},body:JSON.stringify({ttl:1200})});
      if (res.ok) for (const {urls,username,credential} of (await res.json()).iceServers) {
        const relay=[].concat(urls).filter(u=>typeof u==="string" &&
          /^turns?:turn\.cloudflare\.com:\d+(?:\?transport=(?:udp|tcp))?$/.test(u) && !u.includes(":53?"));
        if (relay.length && typeof username==="string" && typeof credential==="string")
          iceServers.push({urls:relay,username,credential});
      }
    } catch { /* Keep local and direct voice usable during provider outages. */ }
  }
  return Response.json({iceServers},{headers:{"Cache-Control":"private, no-store"}});
}
