'use strict';
// The narrator ("Sheriff Cluck") lines. event -> list of variants. Edit, then run: node scripts/gen-voice.js
// (needs ELEVENLABS_API_KEY in the environment; the key is never stored in the repo).
module.exports = {
  welcome: [
    'Howdy, y\'all! Welcome to Truth or Cluck, where the lies are free and the truth is worth five hundred.',
    'Well saddle up, partners. Somebody in this room is a bald-faced liar, and I aim to find out who.',
  ],
  lobby: [
    'Scan that code on the screen and join the herd. Don\'t be shy.',
    'Plenty of room in the coop. Grab your phone and hop on in.',
  ],
  start: [
    'Alright, the coop is open. Let\'s bluff!',
    'Here we go. Remember, a good lie is a gift to your friends.',
  ],
  write: [
    'Time to write a whopper. Make it sound true.',
    'Put on your best poker face and write a lie.',
    'Lie to me, partners. Politely.',
    'Somewhere in here is the truth. Your job is to bury it.',
  ],
  write2: [
    'Things are heating up. Every point counts double now.',
    'Act two, partners. Double points, double the trouble.',
  ],
  quick: [
    'Quickdraw! You\'ve got half the time. Type fast, cowpokes.',
    'Quickdraw round! No time to think. Just fib.',
  ],
  twin: [
    'The Final Cluck! One lie, two questions, triple points. Choose wisely.',
    'This is it, the Final Cluck. Write one lie that fits both questions.',
  ],
  pick: [
    'Now, which one is the truth? Choose carefully.',
    'Somebody here is fibbing. Pick the real answer.',
    'Don\'t be fooled. Well, not too much.',
    'One of these is true. The rest are lies from your own friends.',
  ],
  pick2: [
    'Same lie, second question. Will it fool them twice?',
    'Part two. Look familiar? These lies came along for the ride.',
  ],
  crowd: [
    'And audience, you vote too. Fool the crowd for bonus points.',
  ],
  fooledAll: [
    'Whoo-ee! Somebody fooled the whole room!',
    'That lie was smoother than a Texas two-step.',
    'Now that is a professional liar right there.',
  ],
  nobody: [
    'Nobody found the truth. Y\'all are tougher than a two-dollar steak.',
    'Not one of you got it. The truth hides well.',
  ],
  most: [
    'Most of you got that one. Good eyes, partners.',
    'The truth shines bright on that one. Nicely done.',
  ],
  sharp: [
    'Sharp eye! Only a few of you spotted that one.',
    'Now that\'s a lie detector with a Texas-sized brain.',
  ],
  double: [
    'Double cross! That lie fooled folks twice!',
  ],
  streak: [
    'That\'s a hot streak, partner. Keep it up.',
    'Three in a row. Somebody smells a lie from a mile off.',
  ],
  standings: [
    'Let\'s see who is leading the herd.',
    'Here is how the scoreboard stands.',
    'Check the scoreboard. Somebody is feeling mighty proud.',
  ],
  final: [
    'And that\'s the game! Let\'s see who is the Top Cluck.',
    'The dust has settled. Time to crown a champion.',
  ],
  win: [
    'Congratulations to our champion. A fine liar, and an even finer detective.',
    'Give it up for the Top Cluck! Y\'all come back now, ya hear?',
  ],
  again: [
    'Want another round? The coop is always open.',
  ],
};
