// Which download the hero's button offers. No imports, so node tests load it as is.
// -> 'win', 'mac', 'phone' (Android, iPhone, iPad: nothing to install there, the button goes to the install steps) or 'linux' (the rest)
export function systemOf({platform = '', ua = '', touch = 0} = {}) {
    // iPadOS asks for the desktop page and says MacIntel; a Mac has no touch screen
    if (/android|iphone|ipad|ipod/i.test(`${platform} ${ua}`) || (/mac/i.test(platform) && touch > 1))
        return 'phone';
    if (/win/i.test(platform))
        return 'win';
    if (/mac/i.test(platform))
        return 'mac';
    return 'linux';
}
