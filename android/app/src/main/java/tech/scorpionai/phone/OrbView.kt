package tech.scorpionai.phone

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.view.View
import android.view.animation.LinearInterpolator
import kotlin.math.sin

enum class OrbState { IDLE, LISTENING, THINKING, SPEAKING }

/** The orb: a glowing ball that breathes while idle, pulses while you speak, spins a ring while it thinks and beats while it answers. */
class OrbView(context: Context) : View(context) {
    var state: OrbState = OrbState.IDLE
        set(value) {
            field = value
            invalidate()
        }

    private val ball = Paint(Paint.ANTI_ALIAS_FLAG)
    private val glow = Paint(Paint.ANTI_ALIAS_FLAG)
    private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        color = Color.WHITE
    }
    private var t = 0f
    private val animator = ValueAnimator.ofFloat(0f, 1f).apply {
        duration = 4000
        repeatCount = ValueAnimator.INFINITE
        interpolator = LinearInterpolator()
        addUpdateListener {
            t = it.animatedValue as Float
            invalidate()
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        animator.start()
    }

    override fun onDetachedFromWindow() {
        animator.cancel()
        super.onDetachedFromWindow()
    }

    override fun onDraw(canvas: Canvas) {
        val cx = width / 2f
        val cy = height / 2f
        val base = minOf(width, height) / 2f * 0.6f
        val phase = (t * 2.0 * Math.PI).toFloat()
        val inner: Int
        val outer: Int
        val pulse: Float
        when (state) {
            OrbState.IDLE -> { inner = 0xFFB9C8FF.toInt(); outer = 0xFF4A62D6.toInt(); pulse = 0.03f * sin(phase) }
            OrbState.LISTENING -> { inner = 0xFFC8FFE0.toInt(); outer = 0xFF22A06B.toInt(); pulse = 0.10f * sin(phase * 3f) }
            OrbState.THINKING -> { inner = 0xFFFFE2B9.toInt(); outer = 0xFFD9822B.toInt(); pulse = 0.05f * sin(phase * 2f) }
            OrbState.SPEAKING -> { inner = 0xFFE4C8FF.toInt(); outer = 0xFF8A3FD6.toInt(); pulse = 0.12f * sin(phase * 4f) }
        }
        val r = base * (1f + pulse)
        glow.color = outer
        glow.alpha = 50
        canvas.drawCircle(cx, cy, r * 1.3f, glow)
        ball.shader = RadialGradient(cx - r * 0.25f, cy - r * 0.3f, r * 1.4f, intArrayOf(inner, outer), null, Shader.TileMode.CLAMP)
        canvas.drawCircle(cx, cy, r, ball)
        if (state == OrbState.THINKING) {
            ring.strokeWidth = base * 0.08f
            val e = r * 1.18f
            canvas.drawArc(cx - e, cy - e, cx + e, cy + e, t * 720f, 90f, false, ring)
        }
    }
}
