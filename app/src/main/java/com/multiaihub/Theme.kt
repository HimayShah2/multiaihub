@file:OptIn(ExperimentalTextApi::class)

package com.multiaihub

import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/** Paper editorial: cream stock, ink, thin rules and one vermilion accent. */
object Tokens {
    val paper = Color(0xFFF4F0E6)
    val tint = Color(0xFFEAE4D5)
    val rule = Color(0xFFCFC7B5)
    val ink = Color(0xFF1B1A17)
    val muted = Color(0xFF5F5A50)
    val vermilion = Color(0xFFD9381E)
    /** Darker vermilion, so small text stays readable on cream. */
    val accentText = Color(0xFFB62D16)
}

private fun face(res: Int, weight: Int, opticalSize: Float) = Font(
    res, FontWeight(weight),
    variationSettings = FontVariation.Settings(
        FontVariation.weight(weight), FontVariation.Setting("opsz", opticalSize),
    ),
)

val Display = FontFamily(face(R.font.fraunces, 400, 72f), face(R.font.fraunces, 600, 72f))
val Body = FontFamily(
    face(R.font.dm_sans, 400, 14f), face(R.font.dm_sans, 500, 14f),
    face(R.font.dm_sans, 600, 14f), face(R.font.dm_sans, 700, 14f),
)

private val square = RoundedCornerShape(2.dp)

private fun typography(): Typography {
    val t = Typography()
    fun TextStyleBody(s: androidx.compose.ui.text.TextStyle) = s.copy(fontFamily = Body, letterSpacing = t.bodyMedium.letterSpacing * 0f)
    fun head(s: androidx.compose.ui.text.TextStyle) = s.copy(fontFamily = Display)
    return Typography(
        displayLarge = head(t.displayLarge), displayMedium = head(t.displayMedium), displaySmall = head(t.displaySmall),
        headlineLarge = head(t.headlineLarge), headlineMedium = head(t.headlineMedium), headlineSmall = head(t.headlineSmall),
        titleLarge = head(t.titleLarge), titleMedium = head(t.titleLarge), titleSmall = head(t.titleMedium),
        bodyLarge = TextStyleBody(t.bodyLarge), bodyMedium = TextStyleBody(t.bodyMedium), bodySmall = TextStyleBody(t.bodySmall),
        labelLarge = TextStyleBody(t.labelLarge), labelMedium = TextStyleBody(t.labelMedium), labelSmall = TextStyleBody(t.labelSmall),
    )
}

@Composable
fun HubTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = Tokens.accentText, onPrimary = Color.White,
            secondaryContainer = Tokens.tint, onSecondaryContainer = Tokens.ink,
            background = Tokens.paper, onBackground = Tokens.ink,
            surface = Tokens.paper, onSurface = Tokens.ink,
            surfaceVariant = Tokens.tint, onSurfaceVariant = Tokens.muted,
            surfaceContainer = Tokens.paper, surfaceContainerLow = Tokens.paper,
            surfaceContainerHigh = Tokens.paper, surfaceContainerHighest = Tokens.tint,
            outline = Tokens.muted, outlineVariant = Tokens.rule, error = Tokens.accentText,
        ),
        typography = typography(),
        shapes = Shapes(square, square, square, square, square),
        content = content,
    )
}

/** The one filled button: a square block of vermilion. */
@Composable
fun SolidButton(onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, content: @Composable RowScope.() -> Unit) {
    Button(onClick, modifier.heightIn(min = 48.dp), enabled, shape = square, content = content)
}
