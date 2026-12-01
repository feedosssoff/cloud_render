#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>


#ifdef _WIN32
    #define EXPORT __declspec(dllexport)
#else
    #define EXPORT __attribute__((visibility("default")))
#endif

#ifndef M_PI
    #define M_PI 3.14159265358979323846
#endif


typedef struct {
    float x, y, z;
} Vec3;

typedef struct {
    float x, y, z, w;
} Vec4;

typedef struct {
    float m[16];
} Mat4;




static inline Vec3 vec3_sub(Vec3 a, Vec3 b) {
    Vec3 res = {a.x - b.x, a.y - b.y, a.z - b.z};
    return res;
}

static inline float vec3_dot(Vec3 a, Vec3 b) {
        return a.x*b.x + a.y*b.y + a.z*b.z;
}

static inline Vec3 vec3_cross(Vec3 a, Vec3 b) {
    Vec3 res = {
        a.y*b.z - a.z*b.y,
        a.z*b.x - a.x*b.z,
        a.x*b.y - a.y*b.x
    };
    return res;

    /* примерный алгос <a> X <b>, <a> <b> - вектора
        |  i   j   k  |
        | a.x a.y a.z | = <a> X <b>
        | b.x b.y b.z |   
     
        <a> X <b> = i * det([a.y a.z]) - j * det([a.x a.z]) + k * det([a.x a.y])
                           ([b.y b.z])          ([b.x b.z])          ([b.x b.y])
    */

}

static inline Vec3 vec3_normalize(Vec3 v) {
    float len = v.x*v.x + v.y*v.y + v.z*v.z;
    if (len > 1e-8f) {
        float inv = 1.0f/sqrtf(len);
        Vec3 res = {v.x*inv, v.y*inv, v.z*inv};
        return res;
    }
    Vec3 res = {0.0f, 0.0f, 0.0f};
    return res;
}




EXPORT void mat4_identity(Mat4* out) {
    memset(out->m, 0, 16*sizeof(float));
    out->m[0] = 1.0f;
    out->m[5] = 1.0f;
    out->m[10] = 1.0f;
    out->m[15] = 1.0f;
}

EXPORT void mat4_multiply(const Mat4* a, const Mat4* b, const Mat4* out) {
    Mat4 tmp;
    for (int i = 0; i < 4; i++) {
        int row = i*4;
        for (int j = 0; j < 4; j++) {
            tmp.m[row+j] = 
            a->m[row+0]*b->m[0*4+j] + 
            a->m[row+1]*b->m[1*4+j] + 
            a->m[row+2]*b->m[2*4+j] + 
            a->m[row+3]*b->m[3+4+j];
        }
    }
    memcpy(out->m, tmp.m, 16*sizeof(float));
}

static inline Vec4 mat4_mul_vec4(const Mat4* m, Vec4 v) {
    Vec4 res;
    res.x = m->m[0]*v.x + m->m[1]*v.y + m->m[2]*v.z + m->m[3]*v.w;
    res.y = m->m[4]*v.x + m->m[5]*v.y + m->m[6]*v.z + m->m[7]*v.w;
    res.z = m->m[8]*v.x + m->m[9]*v.y + m->m[10]*v.z + m->m[11]*v.w;
    res.w = m->m[12]*v.x + m->m[13]*v.y + m->m[14]*v.z + m->m[15]*v.w;
    return res;

    /*
    
        (m00 m01 m02 m03)   (x)   (m00*x + m01*y + m02*z + m03*w)
        (m10 m11 m12 m13) * (y) = (m10*x + m11*y + m12*z + m13*w)
        (m20 m21 m22 m23) * (z) = (m20*x + m21*y + m22*z + m23*w)
        (m30 m31 m32 m33)   (w)   (m30*x + m31*y + m32*z + m33*w)

    */

}




EXPORT void mat4_translation(float tx, float ty, float tz, Mat4* out) {
    mat4_identity(out);
    out->m[3] = tx;
    out->m[7] = ty;
    out->m[11] = tz;
}

EXPORT void mat4_scale(float sx, float sy, float sz, Mat4* out) {
    memset(out->m, 0, 16*sizeof(float));
    out->m[0] = sx;
    out->m[5] = sy;
    out->m[10] = sz;
    out->m[15] = 1.0f;
}

EXPORT void mat4_rotation_x(float angle_rad, Mat4* out) {
    mat4_identity(out);
    float c = cosf(angle_rad);
    float s = sinf(angle_rad);
    out->m[5] = c;
    out->m[6] = -s;
    out->m[9] = s;
    out->m[10] = c;
}

EXPORT void mat4_rotation_y(float angle_rad, Mat4* out) {
    mat4_identity(out);
    float c = cosf(angle_rad);
    float s = sinf(angle_rad);
    out->m[0] = c;
    out->m[2] = s;
    out->m[8] = -s;
    out->m[10] = c;
}

EXPORT void mat4_rotation_z(float angle_rad, Mat4* out) {
    mat4_identity(out);
    float c = cosf(angle_rad);
    float s = sinf(angle_rad);
    out->m[0] = c;
    out->m[1] = -s;
    out->m[4] = s;
    out->m[5] = c;
}




EXPORT void mat4_look_at(Vec3 eye, Vec3 target, Vec3 up, Mat4* out) {
    Vec3 f = vec3_normalize(vec3_sub(eye, target));
    Vec3 r = vec3_normalize(vec3_cross(up, f));
    Vec3 u = vec3_cross(f, r);

    mat4_identity(out);
    out->m[0] = r.x; out->m[1] = r.y; out->m[2] = r.z; out->m[3] = -vec3_dot(r, eye);
    out->m[4] = u.x; out->m[5] = u.y; out->m[6] = u.z; out->m[7] = -vec3_dot(u, eye);
    out->m[8] = f.x; out->m[9] = f.y; out->m[10] = f.z; out->m[11] = -vec3_dot(f, eye);
}

EXPORT void mat4_perspective(float fov_deg, float aspect, float z_near, float z_far, Mat4* out) {
    memset(out->m, 0, 16*sizeof(float));
    float fov_rad = fov_deg*((float)M_PI/180.0f);
    float f = 1.0f/tanf(fov_rad*0.5f);
    float nf = 1.0f/(z_near-z_far);

    out->m[0] = f/aspect;
    out->m[5] = f;
    out->m[10] = (z_far + z_near)*nf;
    out->m[11] = (2.0f*z_far*z_near)*nf;
    out->m[14] = -1.0f;
}

EXPORT void mat4_ortho(float left, float right, float bottom, float top, float z_near, float z_far, Mat4* out) {
    mat4_identity();
    out->m[0] = 2.0f/(right-left);
    out->m[5] = 2.0f/(top-bottom);
    out->m[10] = -2.0f/(z_far-z_near);
    out->m[3] = -(right+left)/(right-left);
    out->m[7] = -(top+bottom)/(top-bottom);
    out->m[11] = -(z_far+z_near)/(z_far-z_near);
}

EXPORT void compute_frame(
    const float* in_vertices,
    int vertex_count,
    float angle_x,
    float angle_y,
    float angle_z,
    float scale_factor,
    float cam_distance,
    int projection_mode,
    float viewport_width,
    float viewport_height,
    float* out_screen_coords,
    float* out_mvp_matrix)
{
    Mat4 m_scale, m_rx, m_ry, m_rz, m_temp1, m_temp2, m_model;
    mat4_scale(scale_factor, scale_factor, scale_factor, &m_scale);
    mat4_rotation_x(angle_x, &m_rx);
    mat4_rotation_y(angle_y, &m_ry);
    mat4_rotation_z(angle_z, &m_rz);

    mat4_multiply(&m_ry, &m_rx, &m_temp1);
    mat4_multiply(&m_rz, &m_temp1, &m_temp2);
    mat4_multiply(&m_temp2, &m_scale, &m_model);

    Mat4 m_view;
    Vec3 eye = {0.0f, 0.0f, cam_distance};
    Vec3 target = {0.0f, 0.0f, 0.0f};
    Vec3 up = {0.0f, 1.0f, 0.0f};
    mat4_look_at(eye, target, up, &m_view);

    Mat4 m_proj;
    float aspect = (viewport_height > 0.0f) ? (viewport_width/viewport_height) : 1.0f;

    if (projection_mode == 1)
    {
        float ortho_size = cam_distance*0.6f;
        mat4_ortho(-ortho_size*aspect, ortho_size*aspect, -ortho_size, ortho_size, 0.1f, 100.0f, &m_proj);
    }
    else
        mat4_perspective(60.0f, aspect, 0.1f, 100.0f, &m_proj);

    Mat4 m_view_model, m_mvp;
    mat4_multiply(&m_view, &m_model, &m_view_model);
    mat4_multiply(&m_proj, &m_view_model, &m_mvp);

    if (out_mvp_matrix != NULL)
        memcpy(out_mvp_matrix, m_mvp.m, 16*sizeof(float));

    float half_w = viewport_width*0.5f;
    float half_h = viewport_height*0.5f;

    for (int i = 0; i < vertex_count; i++)
    {
        int idx3 = i*3;
        int idx2 = i*2;

        Vec4 v_local = {
            in_vertices[idx3+0],
            in_vertices[idx3+1],
            in_vertices[idx3+2],
            1.0f 
        };

        Vec4 v_clip = mat4_mul_vec4(&m_mvp, v_local);

        float w = v_clip.w;
        if (fabsf(w) < 1e-5f)
            w = 1e-5f;

        float inv_w = 1.0f/w;
        float x_ndc = v_clip.x*inv_w;
        float y_ndc = v_clip.y*inv_w;

        out_screen_coords[idx2+0] = (x_ndc+1.0f)*half_w;
        out_screen_coords[idx2+1] = (1.0f-y_ndc)*half_h;
    }
}