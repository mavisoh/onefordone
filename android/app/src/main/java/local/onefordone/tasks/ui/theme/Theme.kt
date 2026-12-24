package local.onefordone.tasks.ui.theme

import android.app.Activity
import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat

object OneForDoneColors {
    val Accent = Color(0xFF4772FA)
    val AccentSoft = Color(0xFFEAF0FF)
    val Ink = Color(0xFF191B20)
    val Muted = Color(0xFF767D88)
    val Background = Color(0xFFF6F7F9)
    val Surface = Color(0xFFFFFFFF)
    val SurfaceMuted = Color(0xFFF0F2F5)
    val Divider = Color(0xFFE9EBF0)
    val Red = Color(0xFFE13E39)
    val Amber = Color(0xFFFAA80C)
    val Green = Color(0xFF00A987)
    val Purple = Color(0xFF8672D3)
    val DarkBackground = Color(0xFF121214)
    val DarkSurface = Color(0xFF1C1C20)
    val DarkSurfaceMuted = Color(0xFF26262C)
    val DarkDivider = Color(0xFF313139)
    val DarkText = Color(0xFFF1F2F4)
    val DarkMuted = Color(0xFF9AA0AA)
}

/**
 * Every Material role is defined explicitly. Unset roles fall back to the
 * Material baseline palette (purple/pink), which leaks into DatePicker,
 * TimePicker, dialogs and text fields and breaks the OneForDone visual language.
 */
private val Light = lightColorScheme(
    primary = OneForDoneColors.Accent,
    onPrimary = Color.White,
    primaryContainer = OneForDoneColors.AccentSoft,
    onPrimaryContainer = Color(0xFF16317F),
    inversePrimary = Color(0xFFAFC4FF),
    secondary = Color(0xFF5E6A82),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFEDF0F5),
    onSecondaryContainer = Color(0xFF2A3140),
    tertiary = OneForDoneColors.Green,
    onTertiary = Color.White,
    tertiaryContainer = Color(0xFFE3F6F0),
    onTertiaryContainer = Color(0xFF0B4A3C),
    background = OneForDoneColors.Background,
    onBackground = OneForDoneColors.Ink,
    surface = OneForDoneColors.Surface,
    onSurface = OneForDoneColors.Ink,
    surfaceVariant = OneForDoneColors.SurfaceMuted,
    onSurfaceVariant = OneForDoneColors.Muted,
    surfaceTint = OneForDoneColors.Accent,
    inverseSurface = Color(0xFF2E3138),
    inverseOnSurface = Color(0xFFF4F5F7),
    error = OneForDoneColors.Red,
    onError = Color.White,
    errorContainer = Color(0xFFFFECE9),
    onErrorContainer = Color(0xFF8A1F1B),
    outline = OneForDoneColors.Divider,
    outlineVariant = Color(0xFFEFF1F4),
    scrim = Color(0xFF000000),
    surfaceBright = Color(0xFFFFFFFF),
    surfaceDim = Color(0xFFE7E9EE),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFFAFBFC),
    surfaceContainer = OneForDoneColors.Surface,
    surfaceContainerHigh = Color(0xFFF2F3F6),
    surfaceContainerHighest = Color(0xFFEDEFF3),
)

private val Dark = darkColorScheme(
    primary = Color(0xFF7294FF),
    onPrimary = Color(0xFF0B1B4D),
    primaryContainer = Color(0xFF20346F),
    onPrimaryContainer = Color(0xFFDCE4FF),
    inversePrimary = Color(0xFF3459C9),
    secondary = Color(0xFFB7C0D4),
    onSecondary = Color(0xFF202632),
    secondaryContainer = Color(0xFF2A3140),
    onSecondaryContainer = Color(0xFFDCE2EF),
    tertiary = Color(0xFF42D3B4),
    onTertiary = Color(0xFF00201A),
    tertiaryContainer = Color(0xFF123B33),
    onTertiaryContainer = Color(0xFFB8F4E6),
    background = OneForDoneColors.DarkBackground,
    onBackground = OneForDoneColors.DarkText,
    surface = OneForDoneColors.DarkSurface,
    onSurface = OneForDoneColors.DarkText,
    surfaceVariant = OneForDoneColors.DarkSurfaceMuted,
    onSurfaceVariant = OneForDoneColors.DarkMuted,
    surfaceTint = Color(0xFF7294FF),
    inverseSurface = Color(0xFFE7E8EC),
    inverseOnSurface = Color(0xFF1C1C20),
    error = Color(0xFFFF7B75),
    onError = Color(0xFF3C0908),
    errorContainer = Color(0xFF5B1B18),
    onErrorContainer = Color(0xFFFFDAD6),
    outline = OneForDoneColors.DarkDivider,
    outlineVariant = Color(0xFF292930),
    scrim = Color(0xFF000000),
    surfaceBright = Color(0xFF26262C),
    surfaceDim = Color(0xFF121214),
    surfaceContainerLowest = Color(0xFF0E0E10),
    surfaceContainerLow = Color(0xFF18181B),
    surfaceContainer = OneForDoneColors.DarkSurface,
    surfaceContainerHigh = Color(0xFF2A2A31),
    surfaceContainerHighest = Color(0xFF33333B),
)

private val OneForDoneTypography = Typography(
    displaySmall = TextStyle(fontSize = 32.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.6).sp),
    headlineLarge = TextStyle(fontSize = 28.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.4).sp),
    headlineMedium = TextStyle(fontSize = 24.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.3).sp),
    headlineSmall = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.SemiBold),
    titleLarge = TextStyle(fontSize = 18.sp, fontWeight = FontWeight.SemiBold),
    titleMedium = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.Medium),
    titleSmall = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Medium),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 23.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 17.sp),
    labelLarge = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Medium),
    labelMedium = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Medium),
    labelSmall = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.Medium),
)

@Composable
fun OneForDoneTheme(
    themeMode: String = "system",
    content: @Composable () -> Unit,
) {
    val dark = when (themeMode) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }
    val scheme = if (dark) Dark else Light
    val view = LocalView.current
    val context = LocalContext.current
    if (!view.isInEditMode) {
        SideEffect {
            val activity = context as? Activity ?: return@SideEffect
            val controller = WindowCompat.getInsetsController(activity.window, view)
            controller.isAppearanceLightStatusBars = !dark
            controller.isAppearanceLightNavigationBars = !dark
        }
    }
    MaterialTheme(colorScheme = scheme, typography = OneForDoneTypography, content = content)
}

fun priorityColor(priority: Int): Color = when (priority) {
    3 -> OneForDoneColors.Red
    2 -> OneForDoneColors.Amber
    1 -> Color(0xFF4C8DFF)
    else -> Color(0xFFB9BEC8)
}

fun projectColor(hex: String): Color = runCatching { Color(android.graphics.Color.parseColor(hex)) }
    .getOrElse { OneForDoneColors.Accent }
