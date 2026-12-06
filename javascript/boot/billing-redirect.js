// Плащания now lives inside the teacher app (teacherHomepage.html#payments).
// billing.html keeps old links, bookmarks and Stripe return URLs working.
location.replace('teacherHomepage.html' + location.search + '#payments');
