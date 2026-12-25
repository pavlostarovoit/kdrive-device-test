"""Натискає клавіші (`Tab`) або точки екрана (`281,327`) на віртуальному екрані: запит дозволу Chrome недоступний через DevTools."""
import sys, time
from Xlib import X, XK, display
from Xlib.ext import xtest

d = display.Display()
for key in sys.argv[1:]:
    if "," in key:
        x, y = map(int, key.split(","))
        xtest.fake_input(d, X.MotionNotify, x=x, y=y)
        d.sync()
        time.sleep(0.3)
        xtest.fake_input(d, X.ButtonPress, 1)
        xtest.fake_input(d, X.ButtonRelease, 1)
        d.sync()
        continue
    code = d.keysym_to_keycode(XK.string_to_keysym(key))
    xtest.fake_input(d, X.KeyPress, code)
    xtest.fake_input(d, X.KeyRelease, code)
    d.sync()
    time.sleep(0.2)
