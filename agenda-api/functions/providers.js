async function json(url, options) {
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(7000) });
  const data = await response.json();
  if (!response.ok || data.error) {
    const error = new Error('provider request failed');
    error.code = data.error;
    throw error;
  }
  return data;
}

function headers(token, options) {
  return { headers: { Authorization: 'Bearer ' + token, ...options } };
}

function oauth(options, redirect) {
  const { credentials, authorize, token, scope, extra } = options;
  const request = params => json(token, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: credentials.id, client_secret: credentials.secret, ...params
    })
  });
  return {
    authorization(state, challenge, email) {
      return authorize + '?' + new URLSearchParams({
        client_id: credentials.id, response_type: 'code', redirect_uri: redirect,
        scope, state, code_challenge: challenge, code_challenge_method: 'S256',
        login_hint: email, ...extra
      });
    },
    exchange: (code, verifier) => request({
      grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect
    }),
    refresh: refresh_token => request({ grant_type: 'refresh_token', refresh_token })
  };
}

const event = (title, start, end, allDay) => ({
  title: String(title || 'Compromisso').slice(0, 200), start, end, allDay
});

async function pages(first, load, next, items) {
  let url = first;
  const rows = [];
  for (let index = 0; url && index < 20; index += 1) {
    const data = await load(url);
    rows.push(...items(data));
    url = next(data);
  }
  if (url) throw new Error('calendar pagination limit');
  return rows;
}

function createProviders(config, redirect) {
  const googleEvents = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  const graphEvents = 'https://graph.microsoft.com/v1.0/me/calendarView';
  return {
    google: {
      ...oauth({
        credentials: config.google,
        authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
        token: 'https://oauth2.googleapis.com/token',
        scope: 'openid email https://www.googleapis.com/auth/calendar.events.readonly',
        extra: { access_type: 'offline', prompt: 'consent select_account' }
      }, redirect),
      async identities(token) {
        const user = await json('https://openidconnect.googleapis.com/v1/userinfo', headers(token));
        return user.email_verified === true ? [String(user.email).toLowerCase()] : [];
      },
      async events(token, from, to) {
        const url = new URL(googleEvents);
        url.search = new URLSearchParams({
          timeMin: from, timeMax: to, singleEvents: 'true', maxResults: '250',
          fields: 'nextPageToken,items(summary,start,end,status)'
        });
        return pages(url, next => json(next, headers(token)), data => {
          if (!data.nextPageToken) return null;
          url.searchParams.set('pageToken', data.nextPageToken);
          return url;
        }, data => (data.items || []).filter(e => e.status !== 'cancelled' && e.start && e.end)
          .map(e => event(e.summary, e.start.date || e.start.dateTime, e.end.date || e.end.dateTime, Boolean(e.start.date))));
      }
    },
    microsoft: {
      ...oauth({
        credentials: config.microsoft,
        authorize: 'https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize',
        token: 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token',
        scope: 'offline_access User.Read Calendars.ReadBasic',
        extra: { prompt: 'select_account' }
      }, redirect),
      async identities(token) {
        const user = await json('https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName', headers(token));
        return [user.mail, user.userPrincipalName].filter(Boolean).map(email => email.toLowerCase());
      },
      async events(token, from, to) {
        const url = new URL(graphEvents);
        url.search = new URLSearchParams({
          startDateTime: from, endDateTime: to, $top: '250',
          $select: 'subject,start,end,isAllDay,isCancelled'
        });
        return pages(url, next => json(next, headers(token, { Prefer: 'outlook.timezone="UTC"' })), data => {
          if (!data['@odata.nextLink']) return null;
          const next = new URL(data['@odata.nextLink']);
          if (next.origin + next.pathname !== graphEvents) throw new Error('unexpected calendar link');
          return next;
        }, data => data.value.filter(e => !e.isCancelled && e.start?.dateTime && e.end?.dateTime)
          .map(e => event(e.subject, e.isAllDay ? e.start.dateTime.slice(0, 10) : e.start.dateTime + 'Z',
            e.isAllDay ? e.end.dateTime.slice(0, 10) : e.end.dateTime + 'Z', e.isAllDay)));
      }
    }
  };
}

module.exports = { createProviders };
