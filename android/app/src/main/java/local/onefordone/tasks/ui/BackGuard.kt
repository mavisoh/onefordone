package local.onefordone.tasks.ui

import android.os.SystemClock

/**
 * Compose can deliver one system back event to both the top-most dialog and
 * the activity-level [androidx.activity.compose.BackHandler]. When a picker
 * dialog closes itself the event would otherwise also close the task editor
 * or the quick-add sheet behind it. Child layers mark the event as consumed;
 * the root handler ignores a second delivery in the same short window.
 */
object BackGuard {
    private const val WINDOW_MS = 350L
    private var lastHandledAt = 0L

    fun markHandled() {
        lastHandledAt = SystemClock.elapsedRealtime()
    }

    fun consumeRepeat(): Boolean {
        val now = SystemClock.elapsedRealtime()
        if (now - lastHandledAt <= WINDOW_MS) {
            lastHandledAt = now
            return true
        }
        return false
    }
}
