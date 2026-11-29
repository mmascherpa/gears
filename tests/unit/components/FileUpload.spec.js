import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import FileUpload from '@/components/FileUpload.vue'
import { FILE_SIZE_LIMITS } from '@/utils/fileSizeValidator'

const sized = (name, size) => {
  const file = new File(['x'], name)
  Object.defineProperty(file, 'size', { value: size })
  return file
}

describe('FileUpload.vue', () => {
  let vuetify

  beforeEach(() => {
    vuetify = createVuetify({ components, directives })
  })

  const createWrapper = (props = {}) => mount(FileUpload, {
    props,
    global: { plugins: [vuetify] },
  })

  const select = (wrapper, files) => wrapper.findComponent({ name: 'VFileInput' }).vm.$emit('update:modelValue', files)

  describe('single file (default)', () => {
    it('emits the first selected file', async () => {
      const wrapper = createWrapper()
      const file = sized('a.txt', 3)
      await select(wrapper, [file])
      expect(wrapper.emitted('update:modelValue')).toEqual([[file]])
    })

    it('does not enable multiple selection', () => {
      const wrapper = createWrapper()
      expect(wrapper.find('input[type="file"]').attributes('multiple')).toBeUndefined()
    })
  })

  describe('multiple', () => {
    it('enables multiple selection on the input', () => {
      const wrapper = createWrapper({ multiple: true, modelValue: [] })
      expect(wrapper.find('input[type="file"]').attributes('multiple')).toBeDefined()
    })

    it('emits every selected file as an array', async () => {
      const wrapper = createWrapper({ multiple: true, modelValue: [] })
      const files = [sized('a', 1), sized('b', 2)]
      await select(wrapper, files)
      expect(wrapper.emitted('update:modelValue')).toEqual([[files]])
      expect(wrapper.emitted('validation-change').at(-1)).toEqual([{ isValid: true, hasError: false, hasWarning: false }])
    })

    it('leaves out files over the size limit and shows why', async () => {
      const wrapper = createWrapper({ multiple: true, modelValue: [] })
      const small = sized('small', 1)
      await select(wrapper, [sized('huge.iso', FILE_SIZE_LIMITS.MAX_SIZE + 1), small])

      expect(wrapper.emitted('update:modelValue')).toEqual([[[small]]])
      expect(wrapper.text()).toContain('huge.iso (200 MB) was not added')
    })

    it('emits an empty array when cleared', async () => {
      const wrapper = createWrapper({ multiple: true, modelValue: [sized('a', 1)] })
      await wrapper.findComponent({ name: 'VFileInput' }).vm.$emit('click:clear')
      expect(wrapper.emitted('update:modelValue')).toEqual([[[]]])
    })
  })
})
